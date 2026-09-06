// HTML blocks — a faithful port of templates/base-template.html (the content
// team's reference), one function per <!-- BLOCK --> so an email renders ONLY
// the blocks its copy keys ask for and an empty key never leaves an empty row.
// Every style is already inline (Outlook ignores <style>), which is why there
// is no CSS-inliner dependency; the <style> in the shell only carries the
// mobile + dark-mode media queries that inline styles cannot express.
//
// All text passed in here is ALREADY escaped by the renderer. URLs come through
// `safeUrl` there too. Nothing in this file may introduce user-facing copy.

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "'Playfair Display','Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',Baskerville,Georgia,'Times New Roman',serif";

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
  a { color:#DE2A5C; }
  @media screen and (max-width:600px) {
    .wrap { width:100% !important; }
    .px { padding-left:24px !important; padding-right:24px !important; }
    .h1 { font-size:29px !important; line-height:1.28 !important; }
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
// no border-radius here.
export function masthead(iconUrl: string, brandName: string): string {
  return `    <tr><td align="left" style="padding:4px 0 18px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="30" valign="middle"><img src="${iconUrl}" width="26" height="26" alt="${brandName}" style="width:26px; height:26px; display:block;"></td>
        <td valign="middle" style="padding-left:9px; font:700 12.5px/1 ${SANS}; letter-spacing:.16em; text-transform:uppercase; color:#16172A;">${brandName}</td>
      </tr></table>
    </td></tr>`;
}

export function cardOpen(): string {
  return `    <tr><td class="bg-card" style="background-color:#FFFFFF; border-radius:20px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">`;
}
export function cardClose(): string {
  return `        <tr><td style="height:36px; line-height:36px; font-size:0;">&nbsp;</td></tr>
      </table>
    </td></tr>`;
}
export function contentOpen(): string {
  return `        <tr><td class="px" style="padding:36px 44px 8px 44px;">`;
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
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 22px 0;"><tr><td align="center"><img src="${url}" width="140" height="140" alt="${alt}" style="width:140px; height:140px; display:block;"></td></tr></table>`,
    text: '',
  };
}

export function eyebrow(t: string): Block {
  return {
    html: `          <p class="t-muted" style="margin:0 0 10px 0; font:600 12px/1.4 ${SANS}; letter-spacing:.11em; text-transform:uppercase; color:#DE2A5C;">${t}</p>`,
    text: t.toUpperCase(),
  };
}

export function h1(t: string): Block {
  return {
    html: `          <h1 class="h1 t-ink" style="margin:0 0 18px 0; font:600 33px/1.3 ${SERIF}; color:#16172A; letter-spacing:-.004em;">${t}</h1>`,
    text: t,
  };
}

export function paragraph(t: string): Block {
  return {
    html: `          <p class="t-body" style="margin:0 0 18px 0; font:400 17px/1.62 ${SANS}; color:#3D3E52;">${t}</p>`,
    text: t,
  };
}

// The quiet last line (closing / signoff): serif, no border — a breath, not a
// second pull-quote.
export function closingLine(t: string): Block {
  return {
    html: `          <p class="t-ink" style="margin:6px 0 18px 0; font:500 19px/1.5 ${SERIF}; color:#16172A;">${t}</p>`,
    text: t,
  };
}

// The devotional's opening line ("Hi Ana,") — body type, sitting close to the title.
export function greetingLine(t: string): Block {
  return {
    html: `          <p class="t-body" style="margin:0 0 14px 0; font:400 17px/1.5 ${SANS}; color:#3D3E52;">${t}</p>`,
    text: t,
  };
}

// The author's aside — serif, muted, no rule: her own voice stepping out of
// the argument for one sentence.
export function authorNote(t: string): Block {
  return {
    html: `          <p class="t-muted" style="margin:0 0 18px 0; font:500 17px/1.6 ${SERIF}; color:#6B6A7B;">${t}</p>`,
    text: t,
  };
}

// The invitation — one soft panel asking the reader to do one small thing.
export function callout(t: string): Block {
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px 0;">
            <tr><td class="bg-soft" style="background-color:#FFF3F6; border-radius:14px; padding:18px 22px;">
              <p class="t-body" style="margin:0; font:400 16px/1.6 ${SANS}; color:#3D3E52;">${t}</p>
            </td></tr>
          </table>`,
    text: t,
  };
}

// Sign-off over a bold author name.
export function signature(signOff: string, name: string): Block {
  return {
    html: `          <p class="t-body" style="margin:0 0 22px 0; font:400 17px/1.62 ${SANS}; color:#3D3E52;">${signOff}<br><strong class="t-ink" style="font-weight:600; color:#16172A;">${name}</strong></p>`,
    text: `${signOff}\n${name}`,
  };
}

export function pullQuote(t: string): Block {
  return {
    html: `          <p class="t-ink" style="margin:0 0 20px 0; padding:0 0 0 18px; border-left:3px solid #E8477A; font:500 21px/1.52 ${SERIF}; color:#16172A;">${t}</p>`,
    text: t,
  };
}

export function verse(text: string, ref: string, sparkleUrl: string): Block {
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px 0;">
            <tr><td class="bg-soft" style="background-color:#F1E6EF; border-radius:16px; padding:24px 26px;">
              <img src="${sparkleUrl}" width="13" height="13" alt="" style="float:right; opacity:.7;">
              <p class="t-ink" style="margin:0 0 10px 0; font:500 19px/1.62 ${SERIF}; color:#16172A;">${text}</p>
              <p class="t-muted" style="margin:0; font:600 13px/1.4 ${SANS}; letter-spacing:.11em; text-transform:uppercase; color:#DE2A5C;">${ref}</p>
            </td></tr>
          </table>`,
    text: `"${text}"\n— ${ref}`,
  };
}

// Bulletproof button with the VML fallback Outlook needs.
export function ctaPrimary(label: string, url: string): Block {
  return {
    html: `          <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn" style="margin:8px 0 6px 0;">
            <tr><td align="center" bgcolor="#DE2A5C" style="border-radius:999px;">
              <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${url}" style="height:50px;v-text-anchor:middle;width:280px;" arcsize="50%" fillcolor="#DE2A5C" stroke="f"><w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;"><![endif]-->
              <a href="${url}" style="display:inline-block; padding:15px 34px; font:600 16px/1 ${SANS}; color:#FFFFFF; text-decoration:none; border-radius:999px;">${label}</a>
              <!--[if mso]></center></v:roundrect><![endif]-->
            </td></tr>
          </table>`,
    text: `${label}: ${url}`,
  };
}

export function ctaSecondary(label: string, url: string): Block {
  return {
    html: `          <p style="margin:12px 0 4px 0; font:400 15px/1.5 ${SANS};"><a href="${url}" style="color:#DE2A5C; text-decoration:underline;">${label}</a></p>`,
    text: `${label}: ${url}`,
  };
}

// Small supporting line (rarity_note, stat_line, badge_note, streak_note,
// percentile_line, thanks_line). The renderer only calls this when the value
// exists — HIDE THE WHOLE BLOCK when its variable is empty.
export function metaLine(t: string): Block {
  return {
    html: `          <p class="t-muted" style="margin:14px 0 0 0; font:400 14px/1.5 ${SANS}; color:#8A8794;">${t}</p>`,
    text: t,
  };
}

export function listItems(items: { title: string; desc: string }[]): Block {
  const rows = items.map(i => `            <tr>
              <td width="30" valign="top" style="padding:8px 0; font:400 17px/1.5 sans-serif; color:#E8477A;">&bull;</td>
              <td valign="top" style="padding:8px 0;">
                <p class="t-ink" style="margin:0; font:600 16px/1.45 ${SANS}; color:#16172A;">${i.title}</p>
                <p class="t-muted" style="margin:2px 0 0 0; font:400 15px/1.45 ${SANS}; color:#8A8794;">${i.desc}</p>
              </td>
            </tr>`).join('\n');
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0;">\n${rows}\n          </table>`,
    text: items.map(i => `• ${i.title} — ${i.desc}`).join('\n'),
  };
}

// Stat tiles, three per row; `.stack` breaks them onto their own lines on phones.
export function statRow(stats: { value: string; label: string }[]): Block {
  const rows: string[] = [];
  for (let i = 0; i < stats.length; i += 3) {
    const cells = stats.slice(i, i + 3).map(s => `              <td class="stack bg-soft" width="33%" align="center" style="background-color:#FCE7EE; border-radius:14px; padding:20px 8px;">
                <p class="t-ink" style="margin:0; font:600 32px/1 ${SERIF}; color:#C8214C;">${s.value}</p>
                <p class="t-muted" style="margin:6px 0 0 0; font:400 12px/1.3 ${SANS}; letter-spacing:.05em; text-transform:uppercase; color:#8A8794;">${s.label}</p>
              </td>`).join(`\n              <td width="12"></td>\n`);
    rows.push(`            <tr>\n${cells}\n            </tr>`);
  }
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;">\n${rows.join('\n            <tr><td style="height:12px; font-size:0;">&nbsp;</td></tr>\n')}\n          </table>`,
    text: stats.map(s => `${s.label}: ${s.value}`).join('\n'),
  };
}

export interface PlanCard { title: string; meta?: string; eyebrow?: string; url?: string; cover?: string }

// 1–3 plan cards. A single card (tx_welcome_1's recommended plan) renders full
// width with its eyebrow; several render side by side and stack on phones.
export function planCards(cards: PlanCard[]): Block {
  if (cards.length === 1) {
    const c = cards[0];
    const inner = `${c.eyebrow ? `<p class="t-muted" style="margin:0 0 6px 0; font:600 12px/1.4 ${SANS}; letter-spacing:.11em; text-transform:uppercase; color:#DE2A5C;">${c.eyebrow}</p>` : ''}
                <p class="t-ink" style="margin:0 0 2px 0; font:600 18px/1.35 ${SANS}; color:#16172A;">${c.title}</p>
                ${c.meta ? `<p class="t-muted" style="margin:0; font:400 14px/1.4 ${SANS}; color:#8A8794;">${c.meta}</p>` : ''}`;
    const body = c.url ? `<a href="${c.url}" style="text-decoration:none;">${inner}</a>` : inner;
    return {
      html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 14px 0;">
            <tr><td class="bg-soft" style="background-color:#FCE7EE; border-radius:16px; padding:20px 22px;">${body}</td></tr>
          </table>`,
      text: [c.eyebrow, c.title, c.meta, c.url].filter(Boolean).join('\n'),
    };
  }
  const cells = cards.map(c => {
    const inner = `${c.cover ? `<img src="${c.cover}" width="180" alt="${c.title}" style="width:100%; max-width:180px; border-radius:16px;">` : ''}
                  <p class="t-ink" style="margin:8px 0 2px 0; font:600 15px/1.35 ${SANS}; color:#16172A;">${c.title}</p>
                  ${c.meta ? `<p class="t-muted" style="margin:0; font:400 13px/1.35 ${SANS}; color:#8A8794;">${c.meta}</p>` : ''}`;
    return `              <td class="stack" width="180" valign="top" style="padding:0 12px 12px 0;">
                ${c.url ? `<a href="${c.url}" style="text-decoration:none;">${inner}</a>` : inner}
              </td>`;
  }).join('\n');
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 6px 0;">\n            <tr>\n${cells}\n            </tr>\n          </table>`,
    text: cards.map(c => [c.title, c.meta, c.url].filter(Boolean).join(' · ')).join('\n'),
  };
}

// Transactional fine print (note / fallback link label + raw URL).
export function finePrint(lines: string[]): Block {
  const ps = lines.map(l => `              <p class="t-muted" style="margin:0 0 8px 0; font:400 13px/1.55 ${SANS}; color:#8A8794;">${l}</p>`).join('\n');
  return {
    html: `          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0 0;">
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
  const easyOut = opts.easyOut
    ? `      <p class="t-muted" style="margin:0 0 12px 0; font:400 13px/1.6 ${SANS}; color:#8A8794;">${opts.easyOut}</p>\n`
    : '';
  const linkParts: string[] = [];
  if (opts.links.prefs) linkParts.push(`<a href="${opts.links.prefs}" style="color:#8A8794;">${opts.labels.prefs}</a>`);
  if (opts.links.pause) linkParts.push(`<a href="${opts.links.pause}" style="color:#8A8794;">${opts.labels.pause}</a>`);
  if (opts.links.unsubscribe) linkParts.push(`<a href="${opts.links.unsubscribe}" style="color:#8A8794;">${opts.labels.unsubscribe}</a>`);
  const links = linkParts.length
    ? `      <p class="t-muted" style="margin:0 0 12px 0; font:400 13px/1.6 ${SANS}; color:#8A8794;">${linkParts.join('\n        &nbsp;·&nbsp;\n        ')}</p>`
    : '';
  const textLinks = [
    opts.links.prefs ? `${opts.labels.prefs}: ${opts.links.prefs}` : '',
    opts.links.pause ? `${opts.labels.pause}: ${opts.links.pause}` : '',
    opts.links.unsubscribe ? `${opts.labels.unsubscribe}: ${opts.links.unsubscribe}` : '',
  ].filter(Boolean);
  return {
    html: `    <tr><td class="px" style="padding:26px 44px 0 44px;">
      <p class="t-muted" style="margin:0 0 12px 0; font:400 13px/1.6 ${SANS}; color:#8A8794;">${opts.reason}</p>
${easyOut}${links}
      <p class="t-muted" style="margin:0; font:400 12px/1.6 ${SANS}; color:#A39FAC;">${opts.company}</p>
    </td></tr>`,
    text: [opts.reason, opts.easyOut ?? '', ...textLinks, opts.company].filter(Boolean).join('\n'),
  };
}
