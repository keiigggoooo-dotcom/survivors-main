// During a rolling update the previous server sends raw captures and a
// separate total. Its total already includes the original owner's first capture.
export function warStanding(row) {
  const legacy = row.openingOwner === undefined && Number.isSafeInteger(row.score);
  return {
    captures: legacy ? row.score : row.captures,
    openingOwner: legacy ? row.bonus === 1 || row.score > row.captures : row.openingOwner === true,
  };
}

// The preparation window, in-battle HUD and settlement share this table.
// The crown identifies the owner at the start of this specific round. The battle
// service imports this file too, so the game passes its translator in.
export function warRanking(rows, emblem, uiText) {
  const table = document.createElement("table");
  table.className = "war-ranking";
  table.innerHTML = `<thead><tr><th scope="col">${uiText("公會")}</th><th scope="col">${uiText("攻佔次數")}</th><th scope="col">${uiText("擊殺")}</th></tr></thead>`;
  const settled = rows.some(row => row.holdBonus != null);
  if (settled) {
    const column = document.createElement("th");
    column.scope = "col";
    column.textContent = uiText("結算分數");
    table.tHead.rows[0].append(column);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const { captures, openingOwner } = warStanding(row);
    const tr = body.insertRow();
    const guild = tr.insertCell();
    if (openingOwner) {
      const crown = document.createElement("span");
      crown.className = "war-crown";
      crown.setAttribute("role", "img");
      crown.setAttribute("aria-label", uiText("原城主"));
      crown.title = uiText("原城主，攻佔次數已含當場開場加分");
      crown.textContent = "👑";
      guild.append(crown);
    }
    guild.append(emblem(row.emblem,row.pixels), " " + row.name);
    tr.insertCell().textContent = captures;
    tr.insertCell().textContent = row.kills;
    if (settled) {
      const points = tr.insertCell();
      points.className = "war-points";
      points.textContent = row.score;
      if (row.holdBonus) {
        const badge = document.createElement("small");
        badge.textContent = uiText("守城 +{0}",row.holdBonus);
        points.append(badge);
      }
    }
  }
  return table;
}
