import fs from "node:fs";
import path from "node:path";

// Width and height of a cover image, read from the file itself (PNG, JPEG,
// WebP) so a tall flyer gets a tall card and a wide banner a wide one.
function imageSize(src) {
  try {
    const b = fs.readFileSync(path.join("src", String(src || "").replace(/^\//, "")));
    if (b.toString("ascii", 1, 4) === "PNG") return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
      const kind = b.toString("ascii", 12, 16);
      if (kind === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (kind === "VP8L") { const n = b.readUInt32LE(21); return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 }; }
      if (kind === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch (e) { /* missing or unreadable: fall back to the wide shape */ }
  return { w: 1500, h: 750 };
}

const day = (v) => (v instanceof Date ? v.toISOString() : String(v || "")).slice(0, 10);

// Plain words for the search-result line and the share card: no markdown, no line breaks.
const plain = (s) => String(s || "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#>`]/g, "").replace(/\s+/g, " ").trim();
const clip = (s, n) => { if (s.length <= n) return s; const c = s.slice(0, n - 1); return c.slice(0, c.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "") + "\u2026"; };
const wordsDate = (isoDay) => new Date(isoDay + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
// "6:00 pm" on a given day, as a timestamp with the Eastern offset for that day (winter or summer time).
const t24 = (s) => { const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?\s*$/i.exec(String(s || "")); if (!m) return ""; let h = Number(m[1]) % 12; if (/p/i.test(m[3])) h += 12; return String(h).padStart(2, "0") + ":" + (m[2] || "00"); };
const nyOffset = (isoDay) => { try { const v = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "longOffset" }).formatToParts(new Date(isoDay + "T17:00:00Z")).find((x) => x.type === "timeZoneName").value; const m = /GMT([+-]\d{2}:\d{2})/.exec(v); return m ? m[1] : "-05:00"; } catch (e) { return "-05:00"; } };
const nextDay = (isoDay) => new Date(Date.parse(isoDay + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
const stamp = (isoDay, time) => { const t = t24(time); return t ? isoDay + "T" + t + ":00" + nyOffset(isoDay) : isoDay; };
const eventLine = (data) => {
  const d0 = day(data.page && data.page.date);
  const head = (data.title || "A DC Social Collective night") + (d0 ? ", " + wordsDate(d0) : "") + (data.venue ? " at " + data.venue : "") + ".";
  const first = plain(data.promoText || ((data.sections || [])[0] || {}).text || "").split(/(?<=[.!?])\s/)[0] || "";
  const body = first && first.length > 30 ? first : "A DC Social Collective night for young adults across DC, Maryland, and Virginia.";
  return clip(head + " " + body, 158);
};

export default {
  layout: "event.njk",
  eleventyComputed: {
    // The line Google and share cards show for this night: its own name, date and venue, not the site tagline.
    description: (data) => eventLine(data),
    // What search engines read about the night (name, start and end time, venue, ticket link).
    eventLd: (data) => {
      const d0 = day(data.page && data.page.date); if (!d0) return "";
      const url = (data.site && data.site.url) || "";
      const ld = { "@context": "https://schema.org", "@type": "Event", name: data.title, description: eventLine(data), startDate: stamp(d0, data.time), eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode" };
      const a = t24(data.time), b = t24(data.end);
      if (a && b) ld.endDate = stamp(b < a ? nextDay(d0) : d0, data.end);
      ld.location = { "@type": "Place", name: data.venue || "" }; if (data.address) ld.location.address = data.address;
      ld.organizer = { "@type": "Organization", name: "DC Social Collective", url };
      if (data.image) ld.image = url + data.image;
      if (data.tickets) ld.offers = { "@type": "Offer", url: data.tickets };
      return JSON.stringify(ld).replace(/</g, "\\u003c");
    },
    // A cover taller than it is wide is shown whole in a taller card.
    imageW: (data) => imageSize(data.image).w,
    imageH: (data) => imageSize(data.image).h,
    imagePortrait: (data) => { const s = imageSize(data.image); return s.h > s.w; },
    // The early bird line shows itself out. The site rebuilds every morning,
    // so the day after this date the line is simply gone.
    earlyBirdDay: (data) => day(data.earlyBird),
    // A draft has no page of its own and stays out of the listings and the feed
    // until the Draft switch is turned off in the editor.
    permalink: (data) => (data.draft ? false : "/events/" + data.page.inputPath.split("/").pop().replace(/\.md$/, "") + "/"),
    eleventyExcludeFromCollections: (data) => Boolean(data.draft)
  }
};
