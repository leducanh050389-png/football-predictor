import { extractCells, fetchText, stripTags } from './common.mjs';

const ODDS_URL_BASE = 'https://1x2.titan007.com/oddslist/';

function fmt(n) {
  return Number.isFinite(n) ? Number(n).toFixed(2) : '';
}

function calcReturnRate(win, draw, loss) {
  win = Number(win);
  draw = Number(draw);
  loss = Number(loss);
  if (!(win > 0 && draw > 0 && loss > 0)) return null;
  return win * draw * loss / (win * draw + win * loss + draw * loss);
}

function calcProbabilities(win, draw, loss) {
  const rate = calcReturnRate(win, draw, loss);
  if (!rate) return null;
  return {
    win: `${fmt((rate / Number(win)) * 100)}%`,
    draw: `${fmt((rate / Number(draw)) * 100)}%`,
    loss: `${fmt((rate / Number(loss)) * 100)}%`,
    returnRate: `${fmt(rate * 100)}%`
  };
}

function isReasonableOdds(v) {
  v = Number(v);
  return Number.isFinite(v) && v >= 1.01 && v <= 30;
}

function isValidTriple(a, b, c) {
  if (!isReasonableOdds(a) || !isReasonableOdds(b) || !isReasonableOdds(c)) return false;
  const rate = calcReturnRate(a, b, c);
  return Boolean(rate && rate >= 0.70 && rate <= 1.05);
}

function cleanCompanyName(value) {
  return String(value || '')
    .replace(/\s+/g, '')
    .replace(/[×√☑★☆]/g, '')
    .replace(/^[\d一二三四五六七八九十]+[、.．\-]*/, '')
    .replace(/(走势|详情|历史|主流|交易所|非交易所|删除|筛选|设置|导出Excel)$/g, '')
    .slice(0, 24);
}

function isCompanyName(value) {
  const name = cleanCompanyName(value);
  if (!name || name.length > 24) return false;
  if (/^\d+(?:\.\d+)?%?$/.test(name)) return false;
  if (/^(公司|所有|主胜|平局|客胜|返还率|凯利指数|变化时间|初盘|即时)$/i.test(name)) return false;
  if (/初盘|即时|最高值|最低值|平均值|主胜率|平率|客胜率|概率|返还|凯利/.test(name)) return false;
  return /[\u4e00-\u9fa5A-Za-z]/.test(name);
}

function oddsNumbersFromText(text) {
  const nums = [];
  const re = /(^|[^\d.])(\d{1,2}\.\d{2,3})(?![\d.])/g;
  let m;
  while ((m = re.exec(text || '')) !== null) {
    const v = Number(m[2]);
    if (isReasonableOdds(v)) nums.push(v);
  }
  return nums;
}

function firstValidTriple(nums, start = 0) {
  for (let i = start; i <= nums.length - 3; i++) {
    if (isValidTriple(nums[i], nums[i + 1], nums[i + 2])) {
      return [nums[i], nums[i + 1], nums[i + 2], i];
    }
  }
  return null;
}

function makeEntry(name, nums, rowText, source = 'table') {
  name = cleanCompanyName(name);
  if (!isCompanyName(name) || nums.length < 3) return null;

  let initial = null;
  let current = null;
  if (
    nums.length >= 6 &&
    isValidTriple(nums[0], nums[1], nums[2]) &&
    isValidTriple(nums[3], nums[4], nums[5])
  ) {
    initial = nums.slice(0, 3);
    current = nums.slice(3, 6);
  } else {
    current = firstValidTriple(nums, 0);
  }
  if (!current) return null;

  const entry = {
    name,
    source,
    initialWin: initial ? fmt(initial[0]) : '',
    initialDraw: initial ? fmt(initial[1]) : '',
    initialLoss: initial ? fmt(initial[2]) : '',
    currentWin: fmt(current[0]),
    currentDraw: fmt(current[1]),
    currentLoss: fmt(current[2])
  };
  const timeM = rowText.match(/(?:(?:\d{4}[-/])?\d{1,2}[-/]\d{1,2}\s+)?\d{1,2}:\d{2}/);
  if (timeM) entry.changeTime = timeM[0];
  return entry;
}

function addCompany(result, entry) {
  if (!entry || !isValidTriple(entry.currentWin, entry.currentDraw, entry.currentLoss)) return;
  const key = `${entry.name}|${entry.currentWin}|${entry.currentDraw}|${entry.currentLoss}`;
  if (result.companies.some(c => `${c.name}|${c.currentWin}|${c.currentDraw}|${c.currentLoss}` === key)) return;
  result.companies.push(entry);
}

function average(rows) {
  const valid = rows.filter(r => isValidTriple(r.win, r.draw, r.loss));
  if (!valid.length) return null;
  const sum = valid.reduce((acc, r) => {
    acc.win += Number(r.win);
    acc.draw += Number(r.draw);
    acc.loss += Number(r.loss);
    return acc;
  }, { win: 0, draw: 0, loss: 0 });
  return {
    win: fmt(sum.win / valid.length),
    draw: fmt(sum.draw / valid.length),
    loss: fmt(sum.loss / valid.length)
  };
}

function finalize(result) {
  result.summary.count = result.companies.length;
  result.summary.averageCurrent = average(result.companies.map(c => ({
    win: c.currentWin,
    draw: c.currentDraw,
    loss: c.currentLoss
  })));
  result.summary.averageInitial = average(result.companies.map(c => ({
    win: c.initialWin,
    draw: c.initialDraw,
    loss: c.initialLoss
  })));

  const movement = { winDown: 0, winUp: 0, drawDown: 0, drawUp: 0, lossDown: 0, lossUp: 0 };
  for (const c of result.companies) {
    const iw = Number(c.initialWin), cw = Number(c.currentWin);
    const id = Number(c.initialDraw), cd = Number(c.currentDraw);
    const il = Number(c.initialLoss), cl = Number(c.currentLoss);
    if (Number.isFinite(iw) && Number.isFinite(cw)) cw < iw ? movement.winDown++ : cw > iw ? movement.winUp++ : null;
    if (Number.isFinite(id) && Number.isFinite(cd)) cd < id ? movement.drawDown++ : cd > id ? movement.drawUp++ : null;
    if (Number.isFinite(il) && Number.isFinite(cl)) cl < il ? movement.lossDown++ : cl > il ? movement.lossUp++ : null;
  }
  result.summary.movement = movement;

  if (result.summary.averageCurrent) {
    const p = calcProbabilities(
      result.summary.averageCurrent.win,
      result.summary.averageCurrent.draw,
      result.summary.averageCurrent.loss
    );
    if (p) {
      result.summary.impliedAverage = { win: p.win, draw: p.draw, loss: p.loss };
      result.summary.averageReturnRate = p.returnRate;
    }
  }

  for (const c of result.companies) {
    const p = calcProbabilities(c.currentWin, c.currentDraw, c.currentLoss);
    if (p) {
      c.currentReturnRate = p.returnRate;
      c.currentProbabilities = { win: p.win, draw: p.draw, loss: p.loss };
    }
  }

  result.keyOdds.allCurrent = result.companies.map(c => ({
    name: c.name,
    win: c.currentWin,
    draw: c.currentDraw,
    loss: c.currentLoss
  }));
  if (result.companies[0]) result.keyOdds.ao = { ...result.companies[0] };
  if (result.companies[1]) result.keyOdds.crown = { ...result.companies[1] };
  return result;
}

function parseWinDrawWin(html) {
  const result = { companies: [], summary: {}, keyOdds: {}, _debug: { parsedRows: 0 } };
  const rowRe = /<tr\b[^>]*>[\s\S]*?<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html || '')) !== null) {
    const cells = extractCells(m[0]).map(c => c.text).filter(Boolean);
    if (cells.length < 4) continue;
    const rowText = cells.join(' ');
    if (!/\d{1,2}\.\d{2,3}/.test(rowText)) continue;
    const nums = oddsNumbersFromText(rowText);
    if (nums.length < 3) continue;
    const name = cells.find(isCompanyName) || cells[0];
    const entry = makeEntry(name, nums, rowText, 'table');
    if (entry) {
      addCompany(result, entry);
      result._debug.parsedRows++;
    }
  }

  if (!result.companies.length) {
    const text = stripTags(html).replace(/\s+(?=[\u4e00-\u9fa5A-Za-z])/g, '\n');
    for (const line of text.split(/\n+/)) {
      if (result.companies.length >= 80) break;
      if (!/\d{1,2}\.\d{2,3}/.test(line)) continue;
      const firstNum = line.search(/\d{1,2}\.\d{2,3}/);
      if (firstNum <= 0) continue;
      const name = line.slice(0, firstNum);
      const nums = oddsNumbersFromText(line);
      const entry = makeEntry(name, nums, line, 'text');
      addCompany(result, entry);
    }
  }

  return finalize(result);
}

async function fetchWinDrawWin(matchId) {
  const url = `${ODDS_URL_BASE}${matchId}.htm`;
  const html = await fetchText(url, { referer: 'https://1x2.titan007.com/' });
  const data = parseWinDrawWin(html);
  data.sourceUrl = url;
  return data;
}

export { fetchWinDrawWin, parseWinDrawWin };
