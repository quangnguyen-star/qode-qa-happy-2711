# Todo app

A personal todo app: each person signs up with an email and password and sees only their own data.

**Views** (routes in `apps/web/src/App.tsx`): List (`/`), Board, Timeline, Progress, Shared with me,
Profile, Settings (API keys) and Workflow (custom stages).

**Todo features** (routers in `apps/api/src/app.ts`): tags, priority, subtasks, notes, comments and
activity, dates, PNG/JPEG attachments, saved filters, per-view annotations, lists and shared lists.

The same data is reachable from an AI assistant through a built-in MCP server (below).
Design rules for the UI: `docs/design-guidelines.md`.

## Run

Requires Node.js >= 20 and PostgreSQL (`DATABASE_URL` is required). `PORT` defaults to 5000.

```bash
npm install
cp .env.example .env     # set DATABASE_URL (and PORT if you want another)
npm run db:push          # create the schema
npm run dev              # API on :5000, web dev server on :5173 (proxies /api)
```

Production-style:

```bash
npm run build            # builds web, then the API
npm run start            # API serves the built web app too
```

Docker (adds a local Postgres through the `local` profile; the app is on http://localhost:5000):

```bash
docker compose --profile local up --build
```

Checks:

```bash
npm run test
npm run typecheck
```

On Fleet Control the app runs from `compose.yaml` via `fleet.conf`/`bin/run` and uses the workspace's `DATABASE_URL`.
`GET /api/health` returns `{"status":"ok"}`.

## MCP endpoint

`POST /mcp` is a stateless JSON-RPC 2.0 server (`apps/api/src/mcp/index.ts`) supporting `initialize`,
`ping`, `tools/list` and `tools/call`. Other HTTP methods get 405. Authenticate with
`Authorization: Bearer tdk_...`, an API key created under **Settings** (the page shows the MCP URL);
a missing or bad key gets 401. Requests are rate limited per API key; over the limit returns 429 with `Retry-After`. Every tool acts only on the key
owner's data. Signed-in users can list the same tools at `GET /api/mcp-tools`.

```bash
curl -X POST http://localhost:5000/mcp -H "Authorization: Bearer $TODO_API_KEY" \
  -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Tools (33, from `apps/api/src/mcp/registry.ts`)

Todos
- `list_todos`: list your todos, optionally filtered
- `get_todo`: one todo with description, subtasks, comments and activity
- `create_todo`: create a todo
- `update_todo`: update title, stage, priority or planning fields; stage changes obey the workflow
- `move_todo`: move a todo to another stage, following the workflow
- `delete_todo`: delete one of your todos

Subtasks, notes, comments
- `add_subtask`: add a subtask to a todo
- `update_subtask`: update a subtask's title, done flag or position
- `delete_subtask`: delete a subtask
- `add_note`: append text to a todo's description
- `add_comment`: post a comment on a todo, shown as via Claude

Lists
- `list_lists`: lists you own and lists shared with you (read-only)
- `create_list`: create a list
- `rename_list`: rename a list you own
- `delete_list`: delete a list you own; its todos stay with no list
- `move_todo_to_list`: move a todo into a list, or out with `listId` null

Tags and filters
- `list_tags`: every tag used on your todos
- `add_tag`: add a tag to a todo (max 10 per todo)
- `remove_tag`: remove a tag from a todo
- `list_saved_filters`: list your saved filters

Stages
- `list_stages`: workflow stages and the stages each may move to
- `create_stage`: create a workflow stage
- `update_stage`: update a stage's name, color or allowed moves
- `delete_stage`: delete a stage, moving its todos to another stage
- `set_allowed_moves`: set which stages a stage may move to

Attachments
- `list_attachments`: a todo's images with a download link valid for 10 minutes
- `add_attachment`: attach a PNG or JPEG (up to 2 MB, at most 3 per todo)
- `delete_attachment`: remove an image from a todo

Annotations
- `annotate`: set the annotation on a todo for one view
- `list_annotations`: list your annotations on one view
- `update_annotation`: set the annotation on a todo for one view
- `delete_annotation`: delete the annotation on a todo for one view

Progress
- `get_progress`: counts per category, completion percent, completed per day, overdue, effort, late count
