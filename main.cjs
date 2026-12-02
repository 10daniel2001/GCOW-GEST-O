const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const crypto = require("node:crypto");
const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { promisify } = require("node:util");

const SIDRA_URL = "https://apisidra.ibge.gov.br/values/t/3939/n2/all/v/105/p/last%201/c79/2670";
const SLAUGHTER_SIDRA_URL = "https://apisidra.ibge.gov.br/values/t/1092/n3/all/v/284,285/p/last%2012/c12716/115236/c18/992/c12529/118225";
const REGIONS = new Set(["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"]);
const DATA_FILE = "brasa-data.json";
const AUTH_FILE = "brasa-auth.json";
const scrypt = promisify(crypto.scrypt);
const slaughterRegions = {
  Norte: ["11", "12", "13", "14", "15", "16", "17"],
  Nordeste: ["21", "22", "23", "24", "25", "26", "27", "28", "29"],
  "Centro-Oeste": ["50", "51", "52", "53"],
  Sudeste: ["31", "32", "33", "35"],
  Sul: ["41", "42", "43"]
};
const ufNames = {
  "11": "Rondônia", "12": "Acre", "13": "Amazonas", "14": "Roraima", "15": "Pará", "16": "Amapá", "17": "Tocantins",
  "21": "Maranhão", "22": "Piauí", "23": "Ceará", "24": "Rio Grande do Norte", "25": "Paraíba", "26": "Pernambuco", "27": "Alagoas", "28": "Sergipe", "29": "Bahia",
  "31": "Minas Gerais", "32": "Espírito Santo", "33": "Rio de Janeiro", "35": "São Paulo",
  "41": "Paraná", "42": "Santa Catarina", "43": "Rio Grande do Sul",
  "50": "Mato Grosso do Sul", "51": "Mato Grosso", "52": "Goiás", "53": "Distrito Federal"
};
const ufRegions = new Map(Object.entries(slaughterRegions).flatMap(([region, codes]) => codes.map((code) => [code, region])));

app.setName("GCOW");
app.setAppUserModelId("br.com.brasa.acougue");
const appDataPath = path.join(app.getPath("appData"), "Brasa");
fsSync.mkdirSync(appDataPath, { recursive: true });
app.setPath("userData", appDataPath);
const sessionDataPath = path.join(appDataPath, "session");
fsSync.mkdirSync(sessionDataPath, { recursive: true });
app.setPath("sessionData", sessionDataPath);
let mainWindow = null;
let authenticatedWindowId = null;

async function readAppData() {
  const file = path.join(app.getPath("userData"), DATA_FILE);
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`Não foi possível ler ${DATA_FILE}: ${error.message}`);
  }
}

async function writeAppData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Os dados recebidos para salvar são inválidos.");
  }
  const serialized = JSON.stringify(data);
  if (Buffer.byteLength(serialized, "utf8") > 10 * 1024 * 1024) {
    throw new Error("O arquivo de dados excede o limite de 10 MB.");
  }

  const file = path.join(app.getPath("userData"), DATA_FILE);
  const temporary = `${file}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temporary, serialized, { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, file);
}

function validCpf(value) {
  const cpf = String(value ?? "").replace(/\D/g, "");
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (length) => {
    let sum = 0;
    for (let index = 0; index < length; index += 1) sum += Number(cpf[index]) * (length + 1 - index);
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

async function readAuthRecord() {
  const file = path.join(app.getPath("userData"), AUTH_FILE);
  try {
    const record = JSON.parse(await fs.readFile(file, "utf8"));
    const validHash = (value) => typeof value === "string" && /^[a-f0-9]{128}$/i.test(value);
    const validSalt = (value) => typeof value === "string" && /^[a-f0-9]{32}$/i.test(value);
    if (record.version !== 1 || !validHash(record.cpfHash) || !validHash(record.passwordHash) || !validSalt(record.cpfSalt) || !validSalt(record.passwordSalt)) {
      throw new Error("O arquivo local de autenticação tem um formato inválido.");
    }
    return record;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`Não foi possível ler ${AUTH_FILE}: ${error.message}`);
  }
}

async function writeAuthRecord(record) {
  const file = path.join(app.getPath("userData"), AUTH_FILE);
  const temporary = `${file}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(record), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, file);
}

async function createLocalAccount(credentials) {
  if (await readAuthRecord()) throw new Error("A conta de administrador já está configurada neste computador.");
  const cpf = String(credentials?.cpf ?? "").replace(/\D/g, "");
  const password = String(credentials?.password ?? "");
  if (!validCpf(cpf)) throw new Error("Informe um CPF válido.");
  if (!/^\d{8}$/.test(password)) throw new Error("A senha deve conter exatamente 8 dígitos numéricos.");

  const cpfSalt = crypto.randomBytes(16).toString("hex");
  const passwordSalt = crypto.randomBytes(16).toString("hex");
  const [cpfHash, passwordHash] = await Promise.all([
    scrypt(cpf, Buffer.from(cpfSalt, "hex"), 64),
    scrypt(password, Buffer.from(passwordSalt, "hex"), 64)
  ]);
  await writeAuthRecord({
    version: 1,
    cpfSalt,
    cpfHash: cpfHash.toString("hex"),
    passwordSalt,
    passwordHash: passwordHash.toString("hex")
  });
}

async function verifyLocalAccount(credentials) {
  const record = await readAuthRecord();
  if (!record) throw new Error("A conta de administrador ainda não foi configurada.");
  const cpf = String(credentials?.cpf ?? "").replace(/\D/g, "");
  const password = String(credentials?.password ?? "");
  if (!validCpf(cpf) || !/^\d{8}$/.test(password)) return false;

  const [cpfHash, passwordHash] = await Promise.all([
    scrypt(cpf, Buffer.from(record.cpfSalt, "hex"), 64),
    scrypt(password, Buffer.from(record.passwordSalt, "hex"), 64)
  ]);
  const cpfMatches = crypto.timingSafeEqual(cpfHash, Buffer.from(record.cpfHash, "hex"));
  const passwordMatches = crypto.timingSafeEqual(passwordHash, Buffer.from(record.passwordHash, "hex"));
  return cpfMatches && passwordMatches;
}

function assertMainRenderer(event) {
  if (!mainWindow || event.sender.id !== mainWindow.webContents.id) {
    throw new Error("A solicitação não pertence à janela principal do GCOW.");
  }
}

function requireAuthentication(event) {
  assertMainRenderer(event);
  if (authenticatedWindowId !== event.sender.id) {
    throw new Error("Faça login para acessar os dados do aplicativo.");
  }
}

async function fetchOfficialCattle() {
  const response = await fetch(SIDRA_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    throw new Error(`IBGE/SIDRA respondeu HTTP ${response.status}.`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload) || payload.length < 2) {
    throw new Error("O IBGE retornou uma resposta vazia ou fora do formato esperado.");
  }

  const records = payload.slice(1).map((row) => {
    const heads = Number(row.V);
    if (!REGIONS.has(row.D1N) || !Number.isSafeInteger(heads) || heads < 0 || !/^\d{4}$/.test(row.D3C)) {
      throw new Error("O IBGE retornou um valor inválido para o efetivo bovino.");
    }
    return { region: row.D1N, year: Number(row.D3C), heads };
  });
  if (records.length !== REGIONS.size || new Set(records.map((record) => record.region)).size !== REGIONS.size) {
    throw new Error("A consulta do IBGE não retornou todas as cinco regiões.");
  }

  return {
    records,
    year: Math.max(...records.map((record) => record.year)),
    fetchedAt: new Date().toISOString(),
    sourceUrl: SIDRA_URL
  };
}

async function fetchOfficialSlaughter() {
  const response = await fetch(SLAUGHTER_SIDRA_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`IBGE/SIDRA respondeu HTTP ${response.status} ao consultar abates.`);

  const payload = await response.json();
  if (!Array.isArray(payload) || payload.length < 2) throw new Error("O IBGE retornou uma série de abates vazia ou fora do formato esperado.");

  const groups = new Map();
  const periods = new Set();
  for (const row of payload.slice(1)) {
    const region = ufRegions.get(row.D1C);
    const period = row.D3C;
    const variable = Number(row.D2C);
    if (!region || !/^\d{6}$/.test(period) || ![284, 285].includes(variable)) {
      throw new Error("O IBGE retornou uma observação de abate em formato inválido.");
    }
    periods.add(period);
    const key = `${region}:${period}`;
    if (!groups.has(key)) {
      groups.set(key, {
        region,
        period,
        periodLabel: row.D3N,
        heads: 0,
        carcassWeightKg: 0,
        headsAvailableUfs: new Set(),
        weightAvailableUfs: new Set(),
        headsMissingUfs: new Set(),
        weightMissingUfs: new Set()
      });
    }
    const aggregate = groups.get(key);
    if (aggregate.periodLabel !== row.D3N) throw new Error("O IBGE retornou rótulos divergentes para o mesmo trimestre.");

    const unavailable = row.V === "X";
    const value = Number(row.V);
    if (row.V !== "X" && (!Number.isSafeInteger(value) || value < 0)) {
      throw new Error("O IBGE retornou um valor inválido para a série de abates.");
    }
    if (variable === 284) {
      if (unavailable) aggregate.headsMissingUfs.add(row.D1C);
      else {
        aggregate.heads += value;
        aggregate.headsAvailableUfs.add(row.D1C);
      }
    } else if (unavailable) {
      aggregate.weightMissingUfs.add(row.D1C);
    } else {
      aggregate.carcassWeightKg += value;
      aggregate.weightAvailableUfs.add(row.D1C);
    }
  }

  const records = [...groups.values()].map((aggregate) => {
    const stateCodes = slaughterRegions[aggregate.region];
    return {
      region: aggregate.region,
      year: Number(aggregate.period.slice(0, 4)),
      period: aggregate.period,
      periodLabel: aggregate.periodLabel,
      heads: aggregate.heads,
      carcassWeightKg: aggregate.carcassWeightKg,
      stateCount: stateCodes.length,
      headsAvailableUfs: aggregate.headsAvailableUfs.size,
      weightAvailableUfs: aggregate.weightAvailableUfs.size,
      headsMissingUfs: [...aggregate.headsMissingUfs].map((code) => ufNames[code]),
      weightMissingUfs: [...aggregate.weightMissingUfs].map((code) => ufNames[code])
    };
  }).sort((a, b) => b.period.localeCompare(a.period) || a.region.localeCompare(b.region, "pt-BR"));

  if (periods.size < 1 || records.length !== periods.size * Object.keys(slaughterRegions).length) {
    throw new Error("A consulta do IBGE não retornou períodos trimestrais válidos.");
  }
  return {
    records,
    latestPeriod: [...periods].sort().at(-1),
    fetchedAt: new Date().toISOString(),
    sourceUrl: SLAUGHTER_SIDRA_URL
  };
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 850,
    minHeight: 650,
    title: "GCOW — Gestão do Açougue",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  const appUrl = pathToFileURL(path.join(__dirname, "index.html")).href;
  window.webContents.on("will-navigate", (event, url) => {
    if (url !== appUrl) event.preventDefault();
  });
  const webContentsId = window.webContents.id;
  mainWindow = window;
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
    if (authenticatedWindowId === webContentsId) authenticatedWindowId = null;
  });
  await window.loadFile(path.join(__dirname, "index.html"));
  return window;
}

let writeQueue = Promise.resolve();
ipcMain.handle("auth:status", async (event) => {
  assertMainRenderer(event);
  const record = await readAuthRecord();
  return { setupRequired: !record, authenticated: authenticatedWindowId === event.sender.id };
});
ipcMain.handle("auth:create-account", async (event, credentials) => {
  assertMainRenderer(event);
  await createLocalAccount(credentials);
  authenticatedWindowId = event.sender.id;
  return { authenticated: true };
});
ipcMain.handle("auth:login", async (event, credentials) => {
  assertMainRenderer(event);
  const authenticated = await verifyLocalAccount(credentials);
  if (authenticated) authenticatedWindowId = event.sender.id;
  return { authenticated };
});
ipcMain.handle("app-data:read", (event) => {
  requireAuthentication(event);
  return readAppData();
});
ipcMain.handle("app-data:write", (event, data) => {
  requireAuthentication(event);
  const operation = writeQueue.then(() => writeAppData(data));
  writeQueue = operation.catch(() => undefined);
  return operation;
});
ipcMain.handle("market:fetch-official-cattle", (event) => {
  requireAuthentication(event);
  return fetchOfficialCattle();
});
ipcMain.handle("market:fetch-official-slaughter", (event) => {
  requireAuthentication(event);
  return fetchOfficialSlaughter();
});

app.whenReady().then(async () => {
  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow().catch((error) => {
      dialog.showErrorBox("Não foi possível iniciar o GCOW", error.message);
    });
  });
}).catch((error) => {
  dialog.showErrorBox("Não foi possível iniciar o GCOW", error.message);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

process.on("uncaughtException", (error) => {
  dialog.showErrorBox("Erro inesperado — GCOW", error.message);
});
