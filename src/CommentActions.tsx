import { useCommentState } from "./commentState";
import { accepted } from "./browser";
import { ThumbsUp, ThumbsDown, MessageSquare } from "lucide-react";
import type { Client, comments } from "./browser";
type Row = Awaited<ReturnType<typeof comments>>["items"][number];
type Action = "like" | "dislike" | "unlike" | "undislike" | "reply";

async function perform(
  user: Client,
  id: string,
  row: Row,
  action: Action,
  text: string,
) {
  const token = row.commands[action];
  if (token) {
    return action === "reply"
      ? user.actions.execute("/comment/create_comment_reply", {
          createReplyParams: token,
          commentText: text,
        })
      : user.actions.execute("/comment/perform_comment_action", {
          actions: [token],
        });
  }
  // TV frequently omits the toolbar. Resolve the linked comment before writing.
  const page = await user.getComments(id, "TOP_COMMENTS", row.id);
  for (const thread of page.contents) {
    const target = [thread, ...(thread.replies || [])].find(
      (t) => t.comment?.comment_id === row.id,
    )?.comment;
    if (target)
      return action === "reply" ? target.reply(text) : target[action]();
  }
  throw Error();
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
    patch({ busy: true, error: false });
    try {
      const r = await perform(user, id, row, action, draft?.trim() || "");
      if (
        !accepted(r) ||
        !(
          r.data.actions?.length ||
          r.data.actionResults?.some(
            (x: any) => x.status === "STATUS_SUCCEEDED",
          ) ||
          r.data.frameworkUpdates ||
          r.data.status === "STATUS_SUCCEEDED"
        ) ||
        r.data.actionResults?.some((x: any) => x.status !== "STATUS_SUCCEEDED")
      )
        throw Error();
      if (action === "reply") {
        patch({ draft: undefined, sent: draft?.trim() });
      } else patch({ rating: action.startsWith("un") ? "" : action });
    } catch {
      patch({ error: true });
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
          aria-label="Like comment"
          aria-pressed={rating === "like"}
          disabled={busy || !row.id}
          onClick={() => send(rating === "like" ? "unlike" : "like")}
        >
          <ThumbsUp size={17} />
          {count}
        </button>
        <button
          aria-label="Dislike comment"
          aria-pressed={rating === "dislike"}
          disabled={busy || !row.id}
          onClick={() => send(rating === "dislike" ? "undislike" : "dislike")}
        >
          <ThumbsDown size={17} />
        </button>
        <button
          aria-label="Reply"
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
          <textarea
            autoFocus
            aria-label="Public reply"
            placeholder={"Reply to " + row.author}
            disabled={busy}
            maxLength={10000}
            value={draft}
            onChange={(e) => patch({ draft: e.target.value })}
          />
          <button disabled={busy} onClick={() => patch({ draft: undefined })}>
            Cancel
          </button>
          <button
            disabled={busy || !draft.trim()}
            onClick={() => send("reply")}
          >
            Post public reply
          </button>
        </div>
      )}
      {sent && (
        <div className="sentNote">
          <small role="status">Reply sent to YouTube.</small>
          <p>{sent}</p>
        </div>
      )}
      {error && (
        <small role="alert">
          Couldn’t confirm this action.{" "}
          <a href={url} target="_blank" rel="noreferrer">
            Check on YouTube
          </a>
        </small>
      )}
    </>
  );
}
