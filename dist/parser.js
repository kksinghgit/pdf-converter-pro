function structureBankRows(rows) {
  const dateRx = /^(\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}|\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\s\-][A-Za-z]{3,9},?[\s\-]\d{2,4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4})/;
  const amtRx = /^[\$\€\£\₹]?\s*-?\d{1,3}(?:,\d{2,3})*(?:\.\d{2})(?:\s*(?:CR|DR))?$/i;
  const stopRx = /^(opening balance|closing balance|brought forward|carried forward|statement summary|total\b|page\s+\d+\s+of)/i;

  const grouped = [];
  let cur = null;
  rows.forEach(r => {
    const first = (r[0] || '').trim();
    const lineJoined = r.join(' ').trim();
    if (stopRx.test(lineJoined)) {
      if (cur) { grouped.push(cur); cur = null; }
      return;
    }
    if (dateRx.test(first)) {
      if (cur) grouped.push(cur);
      cur = [...r];
    } else if (cur) {
      cur.push(...r);
    }
  });
  if (cur) grouped.push(cur);

  const out = [['#', 'Date', 'Description', 'Category', 'Debit', 'Credit', 'Balance']];
  let prevBal = null, totDeb = 0, totCred = 0;

  grouped.forEach(toks => {
    const amts = [], desc = [];
    for (let i = 1; i < toks.length; i++) (amtRx.test(toks[i]) ? amts : desc).push(toks[i]);
    if (!amts.length) return;

    const num = s => parseFloat(s.replace(/[\$\€\£\₹,\s]/g, '').replace(/(CR|DR)$/i, ''));
    let deb = '', cred = '', bal = '';

    if (amts.length >= 3) {
      const d = Math.abs(num(amts.at(-3))), c = Math.abs(num(amts.at(-2)));
      bal = num(amts.at(-1));
      if (d > 0) deb = d;
      if (c > 0) cred = c;
    } else if (amts.length === 2) {
      const rawT = num(amts[0]);
      const t = Math.abs(rawT);
      bal = num(amts[1]);
      if (/CR$/i.test(amts[0]) || (prevBal !== null && bal > prevBal + 0.001)) {
        cred = t;
      } else if (/DR$/i.test(amts[0]) || rawT < 0 || (prevBal !== null && bal < prevBal - 0.001)) {
        deb = t;
      } else {
        deb = t;
      }
    } else {
      const rawT = num(amts[0]);
      const t = Math.abs(rawT);
      if (/CR$/i.test(amts[0])) cred = t;
      else deb = t;
    }

    if (bal !== '' && !isNaN(bal)) prevBal = bal;
    if (deb !== '') totDeb += deb;
    if (cred !== '') totCred += cred;
    out.push([out.length, toks[0], desc.join(' '), 'General', deb, cred, bal]);
  });

  return { rows: out, count: out.length - 1, totDeb, totCred };
}
