import { useState } from "react";
import { Field } from "@/components/ui/field";
import { countWords, wordCountLabel } from "@/lib/wordCount";

/** A scratch word counter: the text lives in state only (nothing is stored or sent), so a reload starts empty. */
export function WordCounter() {
  const [text, setText] = useState("");
  return (
    <section className="lh-count">
      <Field id="word-count-input" label="Text to count">
        <textarea
          data-testid="word-count-input"
          className="inp w-full"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <p data-testid="word-count" aria-live="polite" className="lh-small">
        {wordCountLabel(countWords(text))}
      </p>
    </section>
  );
}
