import { tr } from "./locale";
import { read, store } from "./library";

export const defaults = {
  home: true,
  search: true,
  subscriptions: false,
  delay: 540,
  limit: 0,
  captions: true,
  language: "auto",
};
export function previewOptions() {
  const value = read("previewOptions", defaults);
  const valid = { ...defaults };
  for (const k of ["home", "search", "subscriptions", "captions"] as const)
    if (typeof value[k] === "boolean") valid[k] = value[k];
  if ([300, 540, 1000, 2000].includes(value.delay)) valid.delay = value.delay;
  if ([0, 5, 10, 20, 30, 60].includes(value.limit)) valid.limit = value.limit;
  if (
    ["auto", "de", "en", "fr", "es", "it", "pt", "ja"].includes(value.language)
  )
    valid.language = value.language;
  return valid;
}
type Options = typeof defaults;
export function PreviewOptions({
  value,
  change,
  guest,
}: {
  value: Options;
  change: (v: Options) => void;
  guest: boolean;
}) {
  function update(part: Partial<Options>) {
    const next = { ...value, ...part };
    change(next);
    store("previewOptions", next);
  }
  function toggle(
    key: "home" | "search" | "subscriptions" | "captions",
    title: string,
  ) {
    return (
      <label className="row">
        {tr(title)}
        <input
          type="checkbox"
          role="switch"
          checked={value[key]}
          onChange={(e) => update({ [key]: e.target.checked })}
        />
      </label>
    );
  }
  return (
    <details className="previewOptions">
      <summary>{tr("Customize previews")}</summary>
      {toggle("home", "Home previews")}
      {toggle("search", "Search previews")}
      {!guest && toggle("subscriptions", "Subscription previews")}
      <label className="row">
        {tr("Start delay")}
        <select
          value={value.delay}
          onChange={(e) => update({ delay: Number(e.target.value) })}
        >
          {[300, 540, 1000, 2000].map((n) => (
            <option key={n} value={n}>
              {n} ms
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        {tr("Pause preview after")}
        <select
          value={value.limit}
          onChange={(e) => update({ limit: Number(e.target.value) })}
        >
          {[0, 5, 10, 20, 30, 60].map((n) => (
            <option key={n} value={n}>
              {n ? n + " s" : tr("No limit")}
            </option>
          ))}
        </select>
      </label>
      <small>
        {tr("Tap resume to keep watching this preview without a limit.")}
      </small>
      {toggle("captions", "Start with captions")}
      <label className="row">
        {tr("Preview caption language")}
        <select
          value={value.language}
          onChange={(e) => update({ language: e.target.value })}
        >
          {Object.entries({
            auto: tr("Auto"),
            de: "Deutsch",
            en: "English",
            fr: "Français",
            es: "Español",
            it: "Italiano",
            pt: "Português",
            ja: "日本語",
          }).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <small>{tr("Uses available caption tracks. Sound starts muted.")}</small>
    </details>
  );
}
