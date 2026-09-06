// HTML blocks — a faithful port of templates/base-template.html (the content
// team's reference), one function per <!-- BLOCK --> so an email renders ONLY
// the blocks its copy keys ask for and an empty key never leaves an empty row.
// Every style is already inline (Outlook ignores <style>), which is why there
// is no CSS-inliner dependency; the <style> in the shell only carries the
// mobile + dark-mode media queries that inline styles cannot express.
//
// All text passed in here is ALREADY escaped by the renderer. URLs come through
// `safeUrl` there too. Nothing in this file may introduce user-facing copy.
//
// Type system (owner 2026-09-06: "two fonts, consistent sizes and weights,
// more and even air between paragraphs"): TWO families, the sizes in `T` and
// nothing else, weights 400/600 (sans) and 500/600 (serif). Every block ends
// with one of two gaps — GAP_TEXT after running text, GAP_PANEL after a panel,
// button or card row — so the rhythm is the same in every email.

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "'Playfair Display',Georgia,'Times New Roman',serif";

// TWO sizes in the whole mail (owner 2026-09-06): BIG for the title, the
// opening quote and stat numbers; BASE for every other line — body, labels,
// button, hint, cards, footer. Voice changes by family/colour, never by size.
// The masthead's 25px is the one exception he asked for himself.
const T = {
  display: `600 26px/1.35 ${SERIF}`,     // the title (emails that have one)
  lead: `500 26px/1.45 ${SERIF}`,        // the opening quote — the devotional's headline
  stat: `600 26px/1 ${SERIF}`,           // stat tile numbers
  verse: `500 17px/1.7 ${SERIF}`,        // scripture text
  body: `400 17px/1.65 ${SANS}`,         // paragraphs, greeting, aside, closing line, invitation, signature, links
  bodyStrong: `600 17px/1.45 ${SANS}`,   // list / card titles
  label: `600 17px/1.4 ${SANS}`,         // eyebrows, verse reference, stat labels (tracked caps)
  meta: `400 17px/1.65 ${SANS}`,         // supporting lines, card meta, fine print, button hint, footer
  button: `600 17px/1 ${SANS}`,
  masthead: `700 25px/1 ${SANS}`,        // "HER BIBLE" — doubled from 12.5 (owner 2026-09-06)
};
const TRACK = 'letter-spacing:.06em; text-transform:uppercase;';
const GAP_TEXT = 22;
const GAP_PANEL = 28;

const INK = '#16172A';
const BODY = '#3D3E52';
const MUTED = '#8A8794';
const ROSE = '#DE2A5C';

export interface Block { html: string; text: string }

export function shell(opts: {
  locale: string; subject: string; preheader: string; assetBase: string; body: string; footer: string;
}): string {
  const { assetBase } = opts;
  return `<!DOCTYPE html>
<html lang="${opts.locale}" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${opts.subject}</title>
<style>
  @font-face { font-family:'Playfair Display'; font-style:normal; font-weight:600; font-display:swap; src:url(${assetBase}/fonts/playfair-display-600.woff2) format('woff2'); }
  @font-face { font-family:'Playfair Display'; font-style:normal; font-weight:500; font-display:swap; src:url(${assetBase}/fonts/playfair-display-500.woff2) format('woff2'); }
  body, table, td, a { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table, td { mso-table-lspace:0pt; mso-table-rspace:0pt; }
  img { -ms-interpolation-mode:bicubic; border:0; height:auto; line-height:100%; outline:none; text-decoration:none; display:block; }
  table { border-collapse:collapse !important; }
  body { margin:0 !important; padding:0 !important; width:100% !important; }
  a { color:${ROSE}; }
  @media screen and (max-width:600px) {
    .wrap { width:100% !important; }
    .px { padding-left:24px !important; padding-right:24px !important; }
    .stack { display:block !important; width:100% !important; }
    .btn a { display:block !important; width:auto !important; }
  }
  @media (prefers-color-scheme: dark) {
    .bg-page { background-color:#12131F !important; }
    .bg-card { background-color:#1C1D2E !important; }
    .bg-soft { background-color:#262740 !important; }
    .t-ink { color:#ECEAF4 !important; }
    .t-body { color:#C9C5D8 !important; }
    .t-muted { color:#9B97AC !important; }
    .rule { border-color:#32334A !important; }
  }
</style>
</head>
<body class="bg-page" style="margin:0; padding:0; background-color:#FDF4F7;">
<div style="display:none; font-size:1px; color:#FDF4F7; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden;">
  ${opts.preheader}
  &#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;&#8202;&zwnj;&nbsp;
</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg-page" style="background-color:#FDF4F7;">
<tr><td align="center" style="padding:24px 12px 40px 12px;">
  <table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px;">
${opts.body}
${opts.footer}
  </table>
</td></tr>
</table>
</body>
</html>`;
}

// Masthead — LOCALE-AWARE (spec §14). Icon + name come from the locale's brand
// block; the store icons already carry the squircle in their alpha channel, so
// no border-radius here. Icon 34 (+30 %) and name 25px (×2), owner 2026-09-06.
export function masthead(iconUrl: string, brandName: string): string {
  return `    <tr><td align="left" style="padding:4px 0 22px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="34" valign="middle"><img src="${iconUrl}" width="34" height="34" alt="${brandName}" style="width:34px; height:34px; display:block;"></td>
        <td valign="middle" style="padding-left:12px; font:${T.masthead}; letter-spacing:.14em; text-transform:uppercase; color:${INK};">${brandName}</td>
      </tr></table>
    </td></tr>`;
}

export function cardOpen(): string {
  return `    <tr><td class="bg-card" style="background-color:#FFFFFF; border-radius:20px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">`;
}
export function cardClose(): string {
  return `        <tr><td style="height:14px; line-height:14px; font-size:0;">&nbsp;</td></tr>
      </table>
    </td></tr>`;
}
export function contentOpen(): string {
  return `        <tr><td class="px" style="padding:36px 44px 0 44px;">`;
}
export function contentClose(): string {
  return `        </td></tr>`;
}

export function heroImage(url: string, alt: string): Block {
  return {
    html: `        <tr><td><img src="${url}" width="600" alt="${alt}" style="width:100%; max-width:600px; height:auto; border-radius:20px 20px 0 0;"></td></tr>`,
    text: '',
  };
}

// Badge art (the app's CDN PNGs) — centred, sized down for Retina.
export function badgeImage(url: string, alt: string): Block {
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_TEXT}px 0;"><tr><td align="center"><img src="${url}" width="140" height="140" alt="${alt}" style="width:140px; height:140px; display:block;"></td></tr></table>`,
    text: '',
  };
}

export function eyebrow(t: string): Block {
  return {
    html: `          <p class="t-muted" style="margin:0 0 12px 0; font:${T.label}; ${TRACK} color:${ROSE};">${t}</p>`,
    text: t.toUpperCase(),
  };
}

export function h1(t: string): Block {
  return {
    html: `          <h1 class="h1 t-ink" style="margin:0 0 ${GAP_TEXT}px 0; font:${T.display}; color:${INK}; letter-spacing:-.004em;">${t}</h1>`,
    text: t,
  };
}

export function paragraph(t: string): Block {
  return {
    html: `          <p class="t-body" style="margin:0 0 ${GAP_TEXT}px 0; font:${T.body}; color:${BODY};">${t}</p>`,
    text: t,
  };
}

// The devotional's opening line ("Hi Ana,") — body type, before the title.
export function greetingLine(t: string): Block {
  return paragraph(t);
}

// The author's aside — body size, muted grey: her own voice stepping out of
// the argument for one sentence (owner: same size as the body, colour may differ).
export function authorNote(t: string): Block {
  return {
    html: `          <p class="t-muted" style="margin:0 0 ${GAP_TEXT}px 0; font:${T.body}; color:${MUTED};">${t}</p>`,
    text: t,
  };
}

// The invitation — one soft panel asking the reader to do one small thing.
export function callout(t: string): Block {
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_PANEL}px 0;">
            <tr><td class="bg-soft" style="background-color:#FFF3F6; border-radius:14px; padding:20px 24px;">
              <p class="t-body" style="margin:0; font:${T.body}; color:${BODY};">${t}</p>
            </td></tr>
          </table>`,
    text: t,
  };
}

// Sign-off over a bold author name.
export function signature(signOff: string, name: string): Block {
  return {
    html: `          <p class="t-body" style="margin:0 0 ${GAP_PANEL}px 0; font:${T.body}; color:${BODY};">${signOff}<br><strong class="t-ink" style="font-weight:600; color:${INK};">${name}</strong></p>`,
    text: `${signOff}\n${name}`,
  };
}

// The quiet last line (closing / signoff): body size in ink, no border — a
// breath, not a second pull-quote.
export function closingLine(t: string): Block {
  return {
    html: `          <p class="t-ink" style="margin:0 0 ${GAP_TEXT}px 0; font:${T.body}; color:${INK};">${t}</p>`,
    text: t,
  };
}

// The opening quote: lead size, and twice the usual air on both sides (owner
// 2026-09-06) — it is the first thing after the greeting now that the body
// carries no title.
export function pullQuote(t: string): Block {
  return {
    html: `          <p class="t-ink" style="margin:${GAP_TEXT * 2}px 0 ${GAP_PANEL * 2}px 0; padding:0 0 0 18px; border-left:3px solid #E8477A; font:${T.lead}; color:${INK};">${t}</p>`,
    text: t,
  };
}

export function verse(text: string, ref: string, sparkleUrl: string): Block {
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_PANEL}px 0;">
            <tr><td class="bg-soft" style="background-color:#F1E6EF; border-radius:16px; padding:24px 26px;">
              <img src="${sparkleUrl}" width="13" height="13" alt="" style="float:right; opacity:.7;">
              <p class="t-ink" style="margin:0 0 12px 0; font:${T.verse}; color:${INK};">${text}</p>
              <p class="t-muted" style="margin:0; font:${T.label}; ${TRACK} color:${ROSE};">${ref}</p>
            </td></tr>
          </table>`,
    text: `"${text}"\n— ${ref}`,
  };
}

// Bulletproof button with the VML fallback Outlook needs, plus the one line
// under it that tells a reader on a laptop what the link will do (open the
// app, or the store when she has none) — owner 2026-09-06.
export function ctaPrimary(label: string, url: string, hint?: string): Block {
  const hintHtml = hint
    ? `          <p class="t-muted" style="margin:14px 0 ${GAP_PANEL}px 0; font:${T.meta}; color:${MUTED};">${hint}</p>`
    : '';
  return {
    html: `          <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn" style="margin:4px 0 ${hint ? 0 : GAP_PANEL}px 0;">
            <tr><td align="center" bgcolor="${ROSE}" style="border-radius:999px;">
              <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${url}" style="height:50px;v-text-anchor:middle;width:280px;" arcsize="50%" fillcolor="${ROSE}" stroke="f"><w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:17px;font-weight:bold;"><![endif]-->
              <a href="${url}" style="display:inline-block; padding:16px 34px; font:${T.button}; color:#FFFFFF; text-decoration:none; border-radius:999px;">${label}</a>
              <!--[if mso]></center></v:roundrect><![endif]-->
            </td></tr>
          </table>${hintHtml ? `\n${hintHtml}` : ''}`,
    text: `${label}: ${url}${hint ? `\n${hint}` : ''}`,
  };
}

export function ctaSecondary(label: string, url: string): Block {
  return {
    html: `          <p style="margin:0 0 ${GAP_TEXT}px 0; font:${T.body};"><a href="${url}" style="color:${ROSE}; text-decoration:underline;">${label}</a></p>`,
    text: `${label}: ${url}`,
  };
}

// Small supporting line (rarity_note, stat_line, badge_note, streak_note,
// percentile_line, thanks_line). The renderer only calls this when the value
// exists — HIDE THE WHOLE BLOCK when its variable is empty.
export function metaLine(t: string): Block {
  return {
    html: `          <p class="t-muted" style="margin:0 0 ${GAP_TEXT}px 0; font:${T.meta}; color:${MUTED};">${t}</p>`,
    text: t,
  };
}

export function listItems(items: { title: string; desc: string }[]): Block {
  const rows = items.map(i => `            <tr>
              <td width="30" valign="top" style="padding:8px 0; font:${T.body}; color:#E8477A;">&bull;</td>
              <td valign="top" style="padding:8px 0;">
                <p class="t-ink" style="margin:0; font:${T.bodyStrong}; color:${INK};">${i.title}</p>
                <p class="t-muted" style="margin:2px 0 0 0; font:${T.meta}; color:${MUTED};">${i.desc}</p>
              </td>
            </tr>`).join('\n');
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_PANEL - 8}px 0;">\n${rows}\n          </table>`,
    text: items.map(i => `• ${i.title} — ${i.desc}`).join('\n'),
  };
}

// Stat tiles, three per row; `.stack` breaks them onto their own lines on phones.
export function statRow(stats: { value: string; label: string }[]): Block {
  const rows: string[] = [];
  for (let i = 0; i < stats.length; i += 3) {
    const cells = stats.slice(i, i + 3).map(s => `              <td class="stack bg-soft" width="33%" align="center" style="background-color:#FCE7EE; border-radius:14px; padding:20px 8px;">
                <p class="t-ink" style="margin:0; font:${T.stat}; color:#C8214C;">${s.value}</p>
                <p class="t-muted" style="margin:8px 0 0 0; font:${T.label}; ${TRACK} color:${MUTED};">${s.label}</p>
              </td>`).join(`\n              <td width="12"></td>\n`);
    rows.push(`            <tr>\n${cells}\n            </tr>`);
  }
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_PANEL}px 0;">\n${rows.join('\n            <tr><td style="height:12px; font-size:0;">&nbsp;</td></tr>\n')}\n          </table>`,
    text: stats.map(s => `${s.label}: ${s.value}`).join('\n'),
  };
}

export interface PlanCard { title: string; meta?: string; eyebrow?: string; url?: string; cover?: string }

// 1–3 plan cards. A single card (tx_welcome_1's recommended plan) renders full
// width with its eyebrow; several render side by side and stack on phones.
export function planCards(cards: PlanCard[]): Block {
  if (cards.length === 1) {
    const c = cards[0];
    const inner = `${c.eyebrow ? `<p class="t-muted" style="margin:0 0 8px 0; font:${T.label}; ${TRACK} color:${ROSE};">${c.eyebrow}</p>` : ''}
                <p class="t-ink" style="margin:0 0 4px 0; font:${T.bodyStrong}; color:${INK};">${c.title}</p>
                ${c.meta ? `<p class="t-muted" style="margin:0; font:${T.meta}; color:${MUTED};">${c.meta}</p>` : ''}`;
    const body = c.url ? `<a href="${c.url}" style="text-decoration:none;">${inner}</a>` : inner;
    return {
      html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_PANEL}px 0;">
            <tr><td class="bg-soft" style="background-color:#FCE7EE; border-radius:16px; padding:22px 24px;">${body}</td></tr>
          </table>`,
      text: [c.eyebrow, c.title, c.meta, c.url].filter(Boolean).join('\n'),
    };
  }
  const cells = cards.map(c => {
    const inner = `${c.cover ? `<img src="${c.cover}" width="180" alt="${c.title}" style="width:100%; max-width:180px; border-radius:16px;">` : ''}
                  <p class="t-ink" style="margin:10px 0 4px 0; font:${T.bodyStrong}; color:${INK};">${c.title}</p>
                  ${c.meta ? `<p class="t-muted" style="margin:0; font:${T.meta}; color:${MUTED};">${c.meta}</p>` : ''}`;
    return `              <td class="stack" width="180" valign="top" style="padding:0 12px 12px 0;">
                ${c.url ? `<a href="${c.url}" style="text-decoration:none;">${inner}</a>` : inner}
              </td>`;
  }).join('\n');
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_PANEL - 12}px 0;">\n            <tr>\n${cells}\n            </tr>\n          </table>`,
    text: cards.map(c => [c.title, c.meta, c.url].filter(Boolean).join(' · ')).join('\n'),
  };
}

// Transactional fine print (note / fallback link label + raw URL).
export function finePrint(lines: string[]): Block {
  const ps = lines.map(l => `              <p class="t-muted" style="margin:0 0 8px 0; font:${T.meta}; color:${MUTED};">${l}</p>`).join('\n');
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 ${GAP_TEXT - 8}px 0;">
            <tr><td class="rule" style="border-top:1px solid #F0E6EA; padding-top:16px;">\n${ps}\n            </td></tr>
          </table>`,
    text: lines.join('\n'),
  };
}

export interface FooterLinks { prefs?: string; pause?: string; unsubscribe?: string }

// Footer — mandatory on every non-transactional send: reason line, preference
// centre, one-click unsubscribe, and the legal line. `company` already joins
// the legal name with the address WHEN the address is known; while it is empty
// only the name prints (never a TODO placeholder).
export function footer(opts: {
  reason: string; easyOut?: string; company: string; links: FooterLinks;
  labels: { prefs: string; pause: string; unsubscribe: string };
}): Block {
  const line = (t: string, color = MUTED) => `      <p class="t-muted" style="margin:0 0 12px 0; font:${T.meta}; color:${color};">${t}</p>`;
  const easyOut = opts.easyOut ? `${line(opts.easyOut)}\n` : '';
  const linkParts: string[] = [];
  if (opts.links.prefs) linkParts.push(`<a href="${opts.links.prefs}" style="color:${MUTED};">${opts.labels.prefs}</a>`);
  if (opts.links.pause) linkParts.push(`<a href="${opts.links.pause}" style="color:${MUTED};">${opts.labels.pause}</a>`);
  if (opts.links.unsubscribe) linkParts.push(`<a href="${opts.links.unsubscribe}" style="color:${MUTED};">${opts.labels.unsubscribe}</a>`);
  const links = linkParts.length ? line(linkParts.join('\n        &nbsp;·&nbsp;\n        ')) : '';
  const textLinks = [
    opts.links.prefs ? `${opts.labels.prefs}: ${opts.links.prefs}` : '',
    opts.links.pause ? `${opts.labels.pause}: ${opts.links.pause}` : '',
    opts.links.unsubscribe ? `${opts.labels.unsubscribe}: ${opts.links.unsubscribe}` : '',
  ].filter(Boolean);
  return {
    html: `    <tr><td class="px" style="padding:26px 44px 0 44px;">
${line(opts.reason)}
${easyOut}${links}
      <p class="t-muted" style="margin:0; font:${T.meta}; color:#A39FAC;">${opts.company}</p>
    </td></tr>`,
    text: [opts.reason, opts.easyOut ?? '', ...textLinks, opts.company].filter(Boolean).join('\n'),
  };
}
