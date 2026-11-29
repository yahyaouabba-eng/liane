// Faux Google Apps Script en mémoire, pour tester Code.gs sans compte Google.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function createGas() {
  const props = {};
  const files = {}; // id -> {name, mime, bytes, parent}
  const folders = {}; // id -> {name, parent}
  const sheets = {}; // ssId -> {name -> rows[][]}
  let seq = 0;
  const nid = (p) => p + (++seq);

  function folderObj(id) {
    if (!folders[id]) throw new Error('No folder ' + id);
    return {
      getId: () => id,
      getName: () => folders[id].name,
      createFolder: (name) => { const f = nid('fo'); folders[f] = { name, parent: id }; return folderObj(f); },
      getFoldersByName: (name) => {
        const list = Object.keys(folders).filter((k) => folders[k].parent === id && folders[k].name === name);
        let i = 0;
        return { hasNext: () => i < list.length, next: () => folderObj(list[i++]) };
      },
      setTrashed: (v) => { folders[id].trashed = v; },
      getFilesByName: (name) => {
        const list = Object.keys(files).filter((k) => files[k].parent === id && files[k].name === name);
        let i = 0;
        return { hasNext: () => i < list.length, next: () => fileObj(list[i++]) };
      },
      createFile: (blob) => { const f = nid('fi'); files[f] = { ...blob._d, parent: id }; return fileObj(f); },
    };
  }
  function fileObj(id) {
    if (!files[id]) throw new Error('No file ' + id);
    return {
      getId: () => id,
      moveTo: (folder) => { files[id].parent = folder.getId(); },
      getName: () => files[id].name,
      setName: (n) => { files[id].name = n; },
      getBlob: () => ({ getBytes: () => Array.from(files[id].bytes).map((b) => (b > 127 ? b - 256 : b)) }),
    };
  }
  function sheetObj(ssId, name) {
    const rows = () => sheets[ssId][name];
    const sh = {
      getMaxRows: () => 1000,
      getLastRow: () => rows().length,
      setFrozenRows: () => {},
      deleteRow: (r) => { rows().splice(r - 1, 1); },
      getRange: (r, c, nr, nc) => {
        const range = {
          setNumberFormat: () => range,
          setFontWeight: () => range,
          getValues: () => {
            const out = [];
            for (let i = 0; i < nr; i++) {
              const row = rows()[r - 1 + i] || [];
              const o = [];
              for (let j = 0; j < nc; j++) o.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]);
              out.push(o);
            }
            return out;
          },
          setValues: (vals) => {
            vals.forEach((v, i) => {
              while (rows().length < r + i) rows().push([]);
              v.forEach((x, j) => {
                if (typeof x !== 'string') throw new Error('non-string written: ' + x);
                rows()[r - 1 + i][c - 1 + j] = x;
              });
            });
            return range;
          },
        };
        return range;
      },
    };
    return sh;
  }
  function ssObj(ssId) {
    return {
      getId: () => ssId,
      getSheetByName: (n) => (sheets[ssId][n] ? sheetObj(ssId, n) : null),
      insertSheet: (n) => { sheets[ssId][n] = []; return sheetObj(ssId, n); },
      getSheets: () => Object.keys(sheets[ssId]),
      deleteSheet: () => { delete sheets[ssId]['Feuille 1']; },
    };
  }

  const logs = [];
  const ctx = {
    console,
    Logger: { log: (s) => logs.push(String(s)) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = v; },
      }),
    },
    DriveApp: {
      createFolder: (name) => { const f = nid('fo'); folders[f] = { name, parent: null }; return folderObj(f); },
      getFolderById: folderObj,
      getFileById: fileObj,
    },
    SpreadsheetApp: {
      create: (name) => { const id = nid('ss'); sheets[id] = { 'Feuille 1': [] }; files[id] = { name, parent: null }; return ssObj(id); },
      openById: (id) => ssObj(id),
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: () => {},
      formatDate: (d, tz, fmt) => {
        const p = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
          .formatToParts(d).reduce((a, x) => ((a[x.type] = x.value), a), {});
        return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day)
          .replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
      },
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')).map((b) => (b > 127 ? b - 256 : b)),
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => b & 0xff)).toString('base64'),
      newBlob: (bytes, mime, name) => ({ _d: { bytes: Buffer.from(bytes.map((b) => b & 0xff)), mime, name } }),
      computeDigest: (_alg, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ setMimeType: () => ({ content: s }) }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8'), ctx);
  return { ctx, logs, files, folders, sheets, props,
    call: (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).content) };
}

module.exports = { createGas };
