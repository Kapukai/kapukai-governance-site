// Draw only the admitted numeric series. Titles and chart geometry are recomputed for every edition.
const fmt = (n) => n.toLocaleString("en-US");
const sign = (n) => (n < 0 ? "−" : n > 0 ? "+" : "");
const pp = (n) =>
  Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }) + "%";
const rate = (a, b) =>
  a >= 10 ? sign(b - a) + pp((100 * (b - a)) / a) : "Small base";
function verb(a, b) {
  return b > a ? "rose" : b < a ? "fell" : "held steady";
}
const shift = (a, b) =>
  a === b || a < 10 ? verb(a, b) : verb(a, b) + " " + pp((100 * (b - a)) / a);
const source =
  "https://www.uscourts.gov/data-table-report-names/judicial-business";
const dots = ["#ff907c", "#98acbd", "#366e98", "#279795", "#63d7c1", "#dbf8e7"];
const pins = {
  VT: [826, 78],
  NH: [978, 110],
  MA: [984, 150],
  RI: [984, 190],
  CT: [970, 230],
  NJ: [955, 270],
  DE: [940, 310],
  MD: [925, 350],
  DC: [910, 390],
};
const tint = (a, b) =>
  a < 10 || a === b
    ? 1
    : b < a
      ? 0
      : b * 100 < 110 * a
        ? 2
        : b * 100 < 125 * a
          ? 3
          : b * 100 < 150 * a
            ? 4
            : 5;
const desc = [
  "Decrease",
  "Flat or base <10",
  "Up <10%",
  "10–<25%",
  "25–<50%",
  "50% or more",
];
const svg = (box, title, body) =>
  `<svg viewBox="${box}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>`;
const text = (x, y, t, size = 25, ink = "#d9e5ed", align = "middle") =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${align}" fill="${ink}">${t}</text>`;
const legend = (items) =>
  `<div class="legend">${items.map(([color, label]) => `<span><i style="background:${color}"></i>${label}</span>`).join("")}</div>`;
const graph = (label, figure, key = "") =>
  `<div class="graphic"><div class="overline">${label}</div><div class="plot">${figure}</div>${key}</div>`;
const pair = (label, value) =>
  `<div class="pair"><span>${label}</span><b>${value}</b></div>`;
const stat = (cap, value, caption, more) =>
  `<aside class="summary"><div class="overline">${cap}</div><strong>${value}</strong><div class="what">${caption}</div><div class="pairs">${more}</div></aside>`;
const story = (
  frame,
  tag,
  title,
  strip,
  twin,
  tables = "C-2",
  cta = false,
) => ({ frame, tag, title, strip, twin, tables, cta });
export const pick = (r, k) =>
  k === "other" ? r[0] - r[1] : k === "rights" ? r[2] : r[0];
export function totals(d, k, byCourt = false) {
  const map = {};
  for (const [name, rows] of Object.entries(d.district)) {
    const id = byCourt ? name : name.split(",")[0],
      v = (map[id] ??= [0, 0]);
    v[0] += pick(rows.at(-2), k);
    v[1] += pick(rows.at(-1), k);
  }
  const list = Object.values(map),
    up = list.filter(([a, b]) => b > a).length,
    down = list.filter(([a, b]) => b < a).length;
  return { map, up, down, tied: list.length - up - down, count: list.length };
}
function mapView(d, k, label) {
  const { map, up, count } = totals(d, k),
    a = pick(d.all.at(-2), k),
    b = pick(d.all.at(-1), k),
    [p, y] = d.years.slice(-2);
  const shapes = [],
    labels = [];
  for (const o of d.outlines) {
    const { id } = o,
      [x, t] = pins[id] || [o.x, o.y],
      i = tint(...map[id]),
      color = dots[i],
      fg = [2, 3].includes(i) ? "#fff" : "#082538";
    shapes.push(
      `<path d="${o.d}" fill="${color}" stroke="#0a223b" stroke-width="1.6" stroke-linejoin="round"><title>${id} · ${fmt(map[id][1])} · ${rate(...map[id])}</title></path>`,
    );
    labels.push(
      (pins[id]
        ? `<path d="M${o.x} ${o.y}L${x} ${t}" stroke="#a5bcc9" stroke-width="1.8"/><circle cx="${o.x}" cy="${o.y}" r="4" fill="#0b2236"/><rect x="${x - 23}" y="${t - 16}" width="46" height="32" fill="${color}" rx="4"/>`
        : "") + text(x, t + 7, id, 21, fg),
    );
  }
  const territory = ["PR", "GU", "VI", "NMI"]
    .map(
      (id, j) =>
        `<g transform="translate(${494 + j * 135},605)"><rect width="12" height="12" y="-12" rx="1" fill="${dots[tint(...map[id])]}"/>${text(20, 1, id, 20, "#dee9f0", "start")}${text(0, 26, rate(...map[id]), 21, "#f3e4c6", "start")}</g>`,
    )
    .join("");
  const pic = svg(
    "-60 -5 1080 653",
    `${label}. Increases in ${up} of ${count} areas. Alaska and Hawaii inset.`,
    shapes.join("") + labels.join("") + territory,
  );
  const delta = sign(b - a) + fmt(Math.abs(b - a));
  return (
    graph(
      `Annual change by court location　 FY ${p}–${y}`,
      pic,
      legend(dots.map((c, i) => [c, desc[i]])),
    ) +
    stat(
      "United States · FY " + y,
      fmt(b),
      label,
      pair(
        "Annual change",
        `<em class="${b < a ? "loss" : ""}">${rate(a, b)}</em>`,
      ) +
        pair("Change in cases", delta) +
        pair("FY " + p, fmt(a)),
    )
  );
}
function grid(d) {
  const { up, down, tied, count } = totals(d, "filed", true);
  const circles = Array.from({ length: count }, (_, i) => {
    const j = i % 16,
      k = Math.floor(i / 16),
      c = i < up ? dots[4] : i < up + down ? dots[0] : dots[1];
    return `<circle cx="${j * 58 + 42}" cy="${k * 58 + 49}" r="20" fill="${c}"/>`;
  }).join("");
  return (
    graph(
      "One dot per federal district",
      svg(
        "0 0 954 387",
        `${up} higher, ${down} lower, ${tied} unchanged.`,
        circles,
      ),
      legend([
        [dots[4], "More filings"],
        [dots[0], "Fewer filings"],
        [dots[1], "No change"],
      ]),
    ) +
    stat(
      "Districts with an increase",
      up + "<span> / " + count + "</span>",
      "recorded more civil cases",
      pair("Fewer filings", down) + pair("Unchanged", tied),
    )
  );
}
function breakdown(d) {
  const [a, b] = d.all.slice(-2),
    [p, y] = d.years.slice(-2);
  const high = Math.max(a[0], b[0]),
    w = 755;
  const bar = (r, i) => {
    const t = 130 + 193 * i,
      x = 130,
      v = (w * (r[0] - r[1])) / high,
      z = (w * r[1]) / high;
    return (
      text(15, t + 41, "FY " + [p, y][i], 27, "#e2ebf0", "start") +
      `<rect x="${x}" y="${t}" width="${v}" height="64" fill="#55cebc"/><rect x="${x + v}" y="${t}" width="${z}" height="64" fill="#f1bf76"/>` +
      text(x + v + z, t - 18, fmt(r[0]) + " total", 30, "#fcf7ed", "end") +
      text(
        x + 25,
        t + 43,
        fmt(r[0] - r[1]) + " other filings",
        28,
        "#062636",
        "start",
      )
    );
  };
  return (
    graph(
      "Two years of federal civil filings",
      svg(
        "0 40 928 405",
        "Immigration detention habeas filings and all other filings",
        bar(a, 0) + bar(b, 1),
      ),
      legend([
        ["#55cebc", "All other filings"],
        ["#f1bf76", "Immigration detention habeas"],
      ]),
    ) +
    stat(
      "Suit code 463 · FY " + y,
      fmt(b[1]),
      "immigration detention habeas filings",
      pair("FY " + p, fmt(a[1])) +
        pair("Share of FY " + y, pp((100 * b[1]) / b[0])),
    )
  );
}
function trend(d, k, bars, label) {
  const years = d.years.slice(-6),
    v = d.all.slice(-6).map((a) => a[k]);
  const max = Math.max(1, ...v),
    x = (i) => 99 + (i * 751) / (years.length - 1),
    y = (n) => 400 - (297 * n) / max;
  const pts = v.map((n, i) => [x(i), y(n)]);
  const backdrop = [0, 1, 2, 3]
    .map(
      (i) =>
        `<path d="M50 ${400 - i * 99}h850" stroke="#9bbacd" stroke-opacity="${i ? 0.22 : 0.65}" stroke-dasharray="${i ? "6 6" : "0"}"/>`,
    )
    .join("");
  const area = `<defs><linearGradient id="wash" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#60e0c9" stop-opacity=".32"/><stop offset="1" stop-color="#48bdbc" stop-opacity=".02"/></linearGradient></defs><polygon points="99,400 ${pts.join(" ")} 850,400" fill="url(#wash)"/><polyline points="${pts.join(" ")}" fill="none" stroke="#69d9c4" stroke-width="5" stroke-linecap="round"/>`;
  const marks = pts
    .map(([xx, yy], i) => {
      const c = i === pts.length - 1 ? "#f6ca82" : "#7bdecf";
      return (
        (bars
          ? `<rect x="${xx - 43}" y="${yy}" width="86" height="${400 - yy}" fill="${c}" rx="3"/>`
          : `<circle cx="${xx}" cy="${yy}" r="10" stroke="#0c243b" stroke-width="4" fill="${c}"/>`) +
        text(xx, yy - 27, fmt(v[i]), 29, i === pts.length - 1 ? c : "#fff") +
        text(xx, 448, years[i], 26)
      );
    })
    .join("");
  const [a, b] = v.slice(-2);
  return (
    graph(
      "Annual filings by fiscal year",
      svg(
        "0 14 950 476",
        years.map((yr, i) => yr + " · " + fmt(v[i])).join(", "),
        backdrop + (bars ? "" : area) + marks,
      ),
      '<div class="legend">National totals　 /　 U.S. district courts</div>',
    ) +
    stat(
      "FY " + years.at(-1),
      fmt(b),
      label,
      pair("Annual change", rate(a, b)) + pair("FY " + years.at(-2), fmt(a)),
    )
  );
}
function roles(d) {
  const v = d.all.at(-1),
    [n, , , , p, q] = v;
  const parts = [n - p - q, q, p],
    colors = ["#61d6bd", "#f0c47c", "#a3b7f6"];
  let offset = 0;
  const arcs = parts
    .map((x, i) => {
      const l = (x / n) * 100,
        c = `<circle cx="240" cy="245" r="177" pathLength="100" stroke="${colors[i]}" stroke-width="58" fill="none" stroke-dasharray="${l} ${100 - l}" stroke-dashoffset="${-offset}" transform="rotate(-90 240 245)"/>`;
      offset += l;
      return c;
    })
    .join("");
  const labels = parts
    .map(
      (x, i) =>
        `<rect x="491" y="${82 + i * 124}" width="16" height="16" fill="${colors[i]}"/>` +
        text(
          523,
          99 + i * 124,
          ["Private cases", "U.S. as defendant", "U.S. as plaintiff"][i],
          30,
          "#e4ebef",
          "start",
        ) +
        text(
          523,
          149 + i * 124,
          fmt(x) + "  ·  " + pp((100 * x) / n),
          37,
          colors[i],
          "start",
        ),
    )
    .join("");
  const caption = `<div class="scan"><a href="${source}" target="_blank" rel="noopener noreferrer"><img src="/court-report/channel/judicial-business.png" alt="Open U.S. Courts Judicial Business" width="205" height="205"></a><div><div class="overline">U.S. Courts</div><h2>Read the tables</h2><p>Scan or select the code for the Judicial Business archive.</p></div></div>`;
  return (
    graph(
      "Civil cases by U.S. party role",
      svg(
        "0 0 905 490",
        `Private ${parts[0]}, United States as defendant ${q} or plaintiff ${p}`,
        arcs +
          text(240, 245, fmt(n), 52, "#fff") +
          text(240, 288, "civil filings", 26) +
          labels,
      ),
    ) + caption
  );
}

export function program(d) {
  const [a, b] = d.all.slice(-2),
    [p, y] = d.years.slice(-2);
  const locations = totals(d, "filed"),
    districts = totals(d, "filed", true),
    other = totals(d, "other"),
    rights = totals(d, "rights");
  const prev = a[0] - a[1],
    current = b[0] - b[1];
  return [
    story(
      mapView(d, "filed", "federal civil filings"),
      "National map",
      `Federal civil filings ${shift(a[0], b[0])}`,
      `Courts in ${locations.up} of ${locations.count} reporting areas recorded more filings than in FY ${p}.`,
      "Location refers to the filing court. Parties may live elsewhere.",
      "C",
    ),
    story(
      grid(d),
      "Districts",
      `Filings rose in ${districts.up} of ${districts.count} districts`,
      "Each dot represents one district, regardless of its caseload.",
      "Compare the district rows in Table C to see the underlying counts.",
      "C",
    ),
    story(
      breakdown(d),
      "Case mix",
      `What changed in FY ${y}?`,
      `Immigration detention habeas filings ${verb(a[1], b[1])} from ${fmt(a[1])} to ${fmt(b[1])}.`,
      "The gold segment shows one filing category within the national total.",
      "C-2",
    ),
    story(
      mapView(d, "other", "civil filings excluding code 463"),
      "Comparison",
      `Excluding code 463, filings ${shift(prev, current)}`,
      "This comparison removes immigration detention habeas filings from both years.",
      `With that category set aside, filings increased in ${other.up} of ${other.count} reporting areas.`,
      "C · C-2 · C-3",
    ),
    story(
      trend(d, 2, false, "civil rights filings"),
      "Civil rights",
      `Civil rights filings ${shift(a[2], b[2])}`,
      "The courts record the type of suit at filing. A filing alone establishes no violation.",
      "Check the Civil Rights total in Table C-2 for the national count.",
      "C-2",
    ),
    story(
      mapView(d, "rights", "civil rights filings"),
      "Civil rights map",
      `Civil rights filings rose in ${rights.up} of ${rights.count} areas`,
      "This map combines private civil rights filings and those involving the United States.",
      "Reporting areas include the 50 states, D.C. and four territories.",
      "C-2 · C-3",
    ),
    story(
      trend(d, 3, true, "Social Security filings"),
      "Social Security",
      `Social Security filings ${shift(a[3], b[3])}`,
      "These are federal civil cases. The totals cannot show whether benefits were paid.",
      "See the Social Security Laws total in the court’s annual Table C-2.",
      "C-2",
    ),
    story(
      roles(d),
      "U.S. party roles",
      "When was the U.S. a party?",
      `In FY ${y}, the United States appeared as a plaintiff or defendant in ${fmt(b[4] + b[5])} cases.`,
      "Scan the code for U.S. Courts data. Find Table C-2 under Judicial Business.",
      "C-2",
      true,
    ),
  ];
}
