import { createApp } from "./app";
import { backfillWorkflows } from "./store";

const port = Number(process.env.PORT ?? 5000);
createApp().listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
  void backfillWorkflows();
});
