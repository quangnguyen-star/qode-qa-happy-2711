import { Button } from "./button";

export interface ErrorNoticeProps {
  title?: string;
  message: string;
  retry?: () => void;
}

export function ErrorNotice({ title = "Something went wrong", message, retry }: ErrorNoticeProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-[var(--r-card)] border border-[var(--color-destructive)] p-3 text-sm"
    >
      <p className="font-medium text-[var(--color-destructive)]">{title}</p>
      <p>{message}</p>
      {retry && (
        <Button type="button" variant="secondary" size="sm" className="self-start" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
