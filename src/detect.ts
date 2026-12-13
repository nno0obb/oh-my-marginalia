export type Input =
  | { kind: "youtube"; url: string }
  | { kind: "netflix"; url: string }
  | { kind: "image"; url: string }
  | { kind: "web"; url: string }
  | { kind: "query"; text: string };

const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;

export function detect(raw: string): Input {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      const host = u.hostname.replace(/^(www|m|music)\./, "");
      if (host === "youtube.com" || host === "youtu.be") return { kind: "youtube", url: s };
      if (host === "netflix.com") return { kind: "netflix", url: s };
      if (IMAGE_EXT.test(u.pathname)) return { kind: "image", url: s };
      return { kind: "web", url: s };
    } catch {
      // not a valid URL — treat as a search query
    }
  }
  return { kind: "query", text: s };
}

/** File extension for an image, preferring its MIME type over its name/URL. */
export function imageExt(nameOrUrl: string, contentType?: string): string {
  const mime = contentType?.match(/^image\/(png|jpeg|gif|webp)/i)?.[1].toLowerCase();
  const ext = mime ?? nameOrUrl.split(/[?#]/)[0].match(IMAGE_EXT)?.[1].toLowerCase() ?? "png";
  return ext === "jpeg" ? "jpg" : ext;
}
