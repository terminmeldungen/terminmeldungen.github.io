"use strict";

(() => {
  const cdn = "https://cdn.jsdelivr.net/npm/";
  const engine = cdn + "tesseract.js@6.0.1/dist/";
  let loading;

  function loadEngine() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const fail = () => {
          clearTimeout(timeout);
          script.remove();
          reject(Error("Texterkennung konnte nicht geladen werden."));
        };
        const timeout = setTimeout(fail, 15000);
        script.src = engine + "tesseract.min.js";
        script.referrerPolicy = "no-referrer";
        script.onerror = fail;
        script.onload = () => {
          clearTimeout(timeout);
          resolve(window.Tesseract);
        };
        document.head.append(script);
      }).catch(error => {
        loading = undefined;
        throw error;
      });
    }
    return loading;
  }

  const single = values => {
    const distinct = new Map(values.filter(Boolean).map(value => [value.toLocaleLowerCase("de"), value]));
    return distinct.size === 1 ? distinct.values().next().value : "";
  };
  const months = [
    "januar", "februar", "märz", "april", "mai", "juni",
    "juli", "august", "september", "oktober", "november", "dezember",
  ];
  const appointment = /(?:aufma(?:ß|ss)|beratungs|kunden|vor[ -]ort[ -]?)termin/gi;
  const customerLabel = /^(?:name des kunden|kundenname|kundin|kunde|vor-?\s*(?:und|&)\s*nachname)\s*[:–—-]\s*/i;
  const postalTitle = /^\d{5}(?:\s*[-–—,:|]\s*|\s+)(?=\p{L})/u;
  const appointmentTitle = /(?:aufma(?:ß|ss)|beratungs|kunden|vor[ -]ort[ -]?)termin/i;

  function monthNumber(value) {
    const key = value.toLocaleLowerCase("de");
    if (key === "mrz") return 3;
    return months.findIndex(month => month === key || month.slice(0, 3) === key || key === "sept" && month === "september") + 1;
  }

  function isoDate(year, month, day) {
    const stamp = new Date(Date.UTC(year, month - 1, day));
    if (stamp.getUTCFullYear() !== Number(year) || stamp.getUTCMonth() !== Number(month) - 1 ||
        stamp.getUTCDate() !== Number(day)) return "";
    return stamp.toISOString().slice(0, 10);
  }

  function nameFromLine(line) {
    const name = line.replace(customerLabel, "").replace(appointment, " ")
      .replace(/(?<!\d)\d{5}(?!\d)/g, " ").replace(/[|:;,–—]+/g, " ")
      .trim().replace(/^(?:herrn?|frau)\s+/i, "").replace(/^[\s-]+|[\s-]+$/g, "")
      .replace(/\s+/g, " ");
    const words = name.split(" ");
    if (words.length < 2 || words.length > 6 || name.length > 120 ||
        !words.every(word => /^(?:[\p{Lu}][\p{L}'’.-]+|von|van|de|zu|der|den|del)$/u.test(word))) return "";
    return name;
  }

  function dateFromText(lines) {
    const fullDates = [];
    const partialDates = [];
    const visibleYears = [];
    for (const line of lines) {
      for (const match of line.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) fullDates.push(isoDate(match[1], match[2], match[3]));
      for (const match of line.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/g)) fullDates.push(isoDate(match[3], match[2], match[1]));
      for (const match of line.matchAll(/\b(\d{1,2})\.?\s+([a-zä]+)\.?(?:\s+(20\d{2})\b)?/gi)) {
        const month = monthNumber(match[2]);
        if (!month) continue;
        if (match[3]) fullDates.push(isoDate(match[3], month, match[1]));
        else partialDates.push({day: Number(match[1]), month});
      }
      for (const match of line.matchAll(/\b([a-zä]+)\.?\s+(20\d{2})\b/gi)) {
        const month = monthNumber(match[1]);
        if (month) visibleYears.push({month, year: match[2]});
      }
    }
    if (fullDates.some(Boolean)) return {day: single(fullDates), dayInferred: false};
    if (!single(partialDates.map(date => date.month + "-" + date.day))) return {day: "", dayInferred: false};
    const {day, month} = partialDates[0];
    const matchingYears = visibleYears.filter(item => item.month === month).map(item => item.year);
    if (matchingYears.length) return {day: isoDate(single(matchingYears), month, day), dayInferred: false};

    const today = new Date();
    const year = Number(new Intl.DateTimeFormat("de-DE", {year: "numeric", timeZone: "Europe/Berlin"}).format(today));
    const candidates = [year, year - 1, year + 1].map(value => isoDate(value, month, day)).filter(Boolean);
    candidates.sort((a, b) => Math.abs(Date.parse(a) - today) - Math.abs(Date.parse(b) - today));
    return {day: candidates[0] || "", dayInferred: Boolean(candidates.length)};
  }

  function readFields(text) {
    const lines = text.normalize("NFC").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const named = lines.filter(line => customerLabel.test(line));
    const titles = lines.filter(line => appointmentTitle.test(line) || postalTitle.test(line) && nameFromLine(line));
    const wrappedTitles = lines.flatMap((line, index) => /^\d{5}$/.test(line) && lines[index + 1]
      ? [line + " " + lines[index + 1]] : []);
    const postalLabels = lines.filter(line => /\bPLZ\s*[:–—-]?\s*\d{5}\b/i.test(line));
    const findPostal = values => values.flatMap(line => [...line.matchAll(/(?<![\d/+.\w])\d{5}(?![\d/\w])/g)].map(match => match[0]));
    const labelPostal = findPostal(postalLabels);
    const titlePostal = findPostal(titles);
    const labeledName = single(named.map(nameFromLine));
    const titleName = single((titles.length ? titles : wrappedTitles).map(nameFromLine));
    return {
      customer: labeledName || (!named.length ? titleName : ""),
      postal: single(labelPostal.length ? labelPostal : titlePostal.length ? titlePostal : findPostal(lines)),
      ...dateFromText(lines),
    };
  }

  async function recognize(file) {
    const tesseract = await loadEngine();
    const worker = await tesseract.createWorker("deu", 1, {
      workerPath: engine + "worker.min.js",
      corePath: cdn + "tesseract.js-core@6.0.0",
      langPath: cdn + "@tesseract.js-data/deu@1.0.0/4.0.0_best_int",
    });
    try {
      await worker.setParameters({tessedit_pageseg_mode: tesseract.PSM.SPARSE_TEXT});
      const result = await worker.recognize(file);
      return readFields(result.data.text);
    } finally {
      await worker.terminate();
    }
  }

  window.calendarScreenshot = {recognize};
})();
