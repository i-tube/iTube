import { tr } from "./locale";
export function Skeletons({
  count = 3,
  shorts = false,
}: {
  count?: number;
  shorts?: boolean;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={"placeholderCard" + (shorts ? " portrait" : "")}
          aria-hidden={i > 0}
          role={i ? undefined : "status"}
          aria-label={i ? undefined : tr("Loading videos")}
        >
          <div className="skeleton" />
          {!shorts && (
            <div className="placeholderCaption">
              <i />
              <b />
              <span />
            </div>
          )}
        </div>
      ))}
    </>
  );
}
