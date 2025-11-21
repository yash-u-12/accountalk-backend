const SALES_REGEX = /(\d+)\s+([a-zA-Z][a-zA-Z\s-]*)/g;

function parseSales(text = "") {
  const matches = [];
  if (!text.trim()) return matches;

  SALES_REGEX.lastIndex = 0;
  let match;
  while ((match = SALES_REGEX.exec(text)) !== null) {
    const quantity = Number(match[1]);
    const rawItem = match[2]
      .replace(/[.,/#!$%^&*;:{}=_`~()?]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

    if (!Number.isNaN(quantity) && rawItem) {
      matches.push({ quantity, item: rawItem });
    }
  }

  return matches;
}

module.exports = {
  parseSales
};
