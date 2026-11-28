import net from "node:net";
import tls from "node:tls";
import pino from "pino";

const log = pino({ name: "mailer" });

export interface ResetMail {
  to: string;
  link: string;
}

export type SendResetMail = (mail: ResetMail) => Promise<void>;

/** Reads one (possibly multi-line) SMTP reply and resolves with its status code. */
function readReply(socket: net.Socket): Promise<number> {
  return new Promise((resolve, reject) => {
    let buf = "";
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      const lines = buf.split("\r\n").filter(Boolean);
      const last = lines[lines.length - 1];
      if (last && /^\d{3} /.test(last) && buf.endsWith("\r\n")) {
        cleanup();
        resolve(Number(last.slice(0, 3)));
      }
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("error", onError);
    };
    socket.on("data", onData);
    socket.on("error", onError);
  });
}

async function command(socket: net.Socket, line: string, expect: number[]): Promise<void> {
  const reply = readReply(socket);
  socket.write(`${line}\r\n`);
  const code = await reply;
  if (!expect.includes(code)) throw new Error(`SMTP ${code} after ${line.split(" ")[0]}`);
}

/** Minimal SMTP submission over smtp:// or smtps:// (AUTH PLAIN when the URL carries credentials). */
async function sendOverSmtp(url: URL, from: string, mail: ResetMail): Promise<void> {
  const secure = url.protocol === "smtps:";
  const port = Number(url.port) || (secure ? 465 : 25);
  const socket: net.Socket = secure
    ? tls.connect({ host: url.hostname, port, servername: url.hostname })
    : net.connect({ host: url.hostname, port });
  socket.setTimeout(15_000, () => socket.destroy(new Error("SMTP timeout")));
  try {
    const greeting = readReply(socket);
    if (((await greeting) as number) !== 220) throw new Error("SMTP greeting refused");
    await command(socket, "EHLO localhost", [250]);
    if (url.username) {
      const plain = Buffer.from(`\0${decodeURIComponent(url.username)}\0${decodeURIComponent(url.password)}`).toString("base64");
      await command(socket, `AUTH PLAIN ${plain}`, [235]);
    }
    await command(socket, `MAIL FROM:<${from}>`, [250]);
    await command(socket, `RCPT TO:<${mail.to}>`, [250, 251]);
    await command(socket, "DATA", [354]);
    const body = [
      `From: ${from}`,
      `To: ${mail.to}`,
      "Subject: Reset your password",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Use this link within 30 minutes to choose a new password:",
      mail.link,
      "",
      "If you did not ask for this, you can ignore this email.",
    ].join("\r\n");
    await command(socket, `${body}\r\n.`, [250]);
    await command(socket, "QUIT", [221]);
  } finally {
    socket.destroy();
  }
}

/**
 * Sends over SMTP when SMTP_URL is set. Otherwise it logs the reset link as a structured line;
 * in production that line leaves the token out so a log reader cannot take over an account.
 */
export const sendResetMail: SendResetMail = async (mail) => {
  const smtpUrl = process.env.SMTP_URL;
  if (!smtpUrl) {
    const production = process.env.NODE_ENV === "production";
    log.info(production ? { event: "password_reset_link", delivered: false } : { event: "password_reset_link", delivered: false, link: mail.link });
    return;
  }
  await sendOverSmtp(new URL(smtpUrl), process.env.SMTP_FROM ?? "no-reply@localhost", mail);
  log.info({ event: "password_reset_link", delivered: true });
};
