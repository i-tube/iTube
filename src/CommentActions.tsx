import { tr } from "./locale";
import { useCommentState } from "./commentState";
import { reportError } from "./diagnostics";
import { accepted, comments } from "./browser";
import { ThumbsUp, ThumbsDown, MessageSquare } from "lucide-react";
import type { Client } from "./browser";
type Row = Awaited<ReturnType<typeof comments>>["items"][number];
type Action = "like" | "dislike" | "unlike" | "undislike" | "reply";

type Vote = Exclude<Action, "reply">;
const failures = {
  comment_lookup: "Couldn’t load the comment controls. No action was sent.",
  comment_unavailable: "YouTube didn’t offer this action for this comment.",
  comment_rejected: "YouTube declined this action.",
  comment_unconfirmed:
    "Couldn’t verify the change. Check YouTube before trying again.",
};
type Failure = keyof typeof failures;

function matches(row: Row | undefined, action: Vote) {
  if (!row) return false;
  if (action === "like") return row.liked;
  if (action === "dislike") return row.disliked;
  return row.neutral && !row.liked && !row.disliked;
}
async function detail(user: Client, row: Row) {
  const page = await comments(user, row.replyToken || row.sourceToken, true);
  return page.items.find((item) => item.id === row.id);
}

async function perform(
  user: Client,
  id: string,
  row: Row,
  action: Action,
  text: string,
): Promise<Failure | undefined> {
  let token = row.commands[action];
  let write;
  if (
    !token &&
    action !== "reply" &&
    row.replyToken &&
    row.replyToken !== row.sourceToken
  ) {
    // The TV list often has no buttons. Its detail view includes the parent
    // and replies, so never use the first toolbar without checking its owner.
    const current = await detail(user, row);
    if (matches(current, action)) return;
    token = current?.commands[action];
  }
  if (token) {
    const command = token;
    write = () =>
      action === "reply"
        ? user.actions.execute("/comment/create_comment_reply", {
            createReplyParams: command,
            commentText: text,
          })
        : user.actions.execute("/comment/perform_comment_action", {
            client: "TV",
            actions: [command],
          });
  } else {
    // Retain linked lookups for comments without TV controls. Only use
    // a service command for the exact target, never a sign-in prompt.
    const page = await user.getComments(id, "TOP_COMMENTS", row.id);
    const target = page.contents
      .flatMap((t) => [t, ...(t.replies || [])])
      .find((t) => t.comment?.comment_id === row.id)?.comment;
    if (!target || target.prepare_account_command) return "comment_unavailable";
    if (action === "reply") {
      target.setActions(user.actions);
      if (!target.reply_command) return "comment_unavailable";
      write = () => target.reply(text);
    } else {
      const command = target[`${action}_command` as const];
      if (command?.name !== "performCommentActionEndpoint")
        return "comment_unavailable";
      write = () => command.call(user.actions, { client: "TV" });
    }
  }
  try {
    const r = await write();
    if (!accepted(r)) return "comment_rejected";
    const results = r.data.actionResults;
    if (
      Array.isArray(results) &&
      results.some((x) => x.status === "STATUS_FAILED" || x.error)
    )
      return "comment_rejected";
    if (
      r.data.status === "STATUS_SUCCEEDED" ||
      (results?.length &&
        results.every((x: any) => x.status === "STATUS_SUCCEEDED"))
    )
      return;
    // A toast or an unrelated entity update alone does not confirm a vote.
    if (
      action === "reply" &&
      (r.data.actions?.length || r.data.frameworkUpdates)
    )
      return;
  } catch {
    // A transport failure can occur after YouTube has applied a write.
  }
  if (
    action !== "reply" &&
    matches(await detail(user, row).catch(() => undefined), action)
  )
    return;
  return "comment_unconfirmed";
}
export function CommentActions({
  row,
  id,
  user,
  url,
}: {
  row: Row;
  id: string;
  user: Client;
  url: string;
}) {
  const initial = row.liked ? "like" : row.disliked ? "dislike" : "";
  const [{ rating = initial, busy, draft, error, sent }, patch] =
    useCommentState(user, id + "/" + row.id);
  async function send(action: Action) {
    if (busy || !row.id) return;
    const voting = action !== "reply";
    if (
      !patch({
        busy: true,
        error: false,
        ...(voting ? { rating: action.startsWith("un") ? "" : action } : {}),
      })
    )
      return;
    try {
      const problem = await perform(user, id, row, action, draft?.trim() || "");
      if (problem) {
        reportError(problem);
        patch({ error: problem, ...(voting ? { rating } : {}) });
        return;
      }
      if (action === "reply") {
        patch({ draft: undefined, sent: draft?.trim() });
      }
    } catch {
      reportError("comment_lookup");
      patch({ error: "comment_lookup", ...(voting ? { rating } : {}) });
    } finally {
      patch({ busy: false });
    }
  }
  const count = /^\d*$/.test(row.likes)
    ? Math.max(
        0,
        Number(row.likes) + Number(rating === "like") - Number(row.liked),
      ) || ""
    : row.likes;
  return (
    <>
      <div className="commentTools">
        <button
          aria-label={tr("Like comment")}
          aria-pressed={rating === "like"}
          disabled={busy || !row.id}
          onClick={() => send(rating === "like" ? "unlike" : "like")}
        >
          <ThumbsUp size={17} />
          {count}
        </button>
        <button
          aria-label={tr("Dislike comment")}
          aria-pressed={rating === "dislike"}
          disabled={busy || !row.id}
          onClick={() => send(rating === "dislike" ? "undislike" : "dislike")}
        >
          <ThumbsDown size={17} />
        </button>
        <button
          aria-label={tr("Reply")}
          disabled={busy || !row.id}
          onClick={() => {
            patch({
              draft: draft === undefined ? "" : undefined,
              error: false,
            });
          }}
        >
          <MessageSquare size={17} />
        </button>
      </div>
      {draft !== undefined && (
        <div className="inlineReply">
          <blockquote>
            {row.author} · {row.body.slice(0, 120)}
          </blockquote>
          {busy && (
            <p role="status">
              {tr("Sending reply · ")}
              {draft}
            </p>
          )}
          <textarea
            autoFocus
            aria-label={tr("Public reply")}
            placeholder={tr("Reply to") + " " + row.author}
            disabled={busy}
            maxLength={10000}
            value={busy ? "" : draft}
            onChange={(e) => patch({ draft: e.target.value })}
          />
          <button disabled={busy} onClick={() => patch({ draft: undefined })}>
            {tr("Cancel")}
          </button>
          <button
            disabled={busy || !draft.trim()}
            onClick={() => send("reply")}
          >
            {tr("Post public reply")}
          </button>
        </div>
      )}
      {sent && (
        <div className="sentNote">
          <small role="status">{tr("Reply sent to YouTube.")}</small>
          <p>{sent}</p>
        </div>
      )}
      {error && (
        <small role="alert">
          {typeof error === "string"
            ? failures[error]
            : failures.comment_unconfirmed}{" "}
          <a href={url} target="_blank" rel="noreferrer">
            {tr("Check on YouTube")}
          </a>
        </small>
      )}
    </>
  );
}
