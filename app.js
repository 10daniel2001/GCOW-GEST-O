const REGIONS = ["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"];
const COMMON_CUTS = [
  "Acém", "Alcatra", "Capa de filé", "Carne de pescoço", "Costela", "Coxão duro",
  "Coxão mole", "Cupim", "Filé mignon", "Fraldinha", "Lagarto", "Músculo",
  "Paleta", "Patinho", "Peito", "Picanha", "Ponta de peito", "Retalho"
];
const emptyData = () => ({
  stock: [],
  cattle: [],
  officialCattle: [],
  officialCattleUpdatedAt: null,
  officialSlaughter: [],
  officialSlaughterUpdatedAt: null,
  prices: [],
  movements: [],
  sales: [],
  receipts: []
});
let data = emptyData();
let activePage = "inicio";
let authMode = "login";

function normalizeData(saved) {
  if (!saved) return emptyData();
  if (!Array.isArray(saved.stock) || !Array.isArray(saved.cattle) || !Array.isArray(saved.prices)) {
    throw new Error("O arquivo local de dados tem um formato inválido.");
  }
  return {
    ...emptyData(),
    ...saved,
    movements: Array.isArray(saved.movements) ? saved.movements : [],
    sales: Array.isArray(saved.sales) ? saved.sales : [],
    receipts: Array.isArray(saved.receipts) ? saved.receipts : [],
    officialCattle: Array.isArray(saved.officialCattle) ? saved.officialCattle : [],
    officialSlaughter: Array.isArray(saved.officialSlaughter) ? saved.officialSlaughter : []
  };
}

async function loadData() {
  if (!window.brasa) throw new Error("Inicie o GCOW pelo aplicativo desktop; não abra o arquivo HTML diretamente.");
  return normalizeData(await window.brasa.loadData());
}

async function saveData() {
  if (!window.brasa) throw new Error("O armazenamento local só está disponível no aplicativo desktop.");
  await window.brasa.saveData(data);
}

async function persistData() {
  try {
    await saveData();
    return true;
  } catch (error) {
    console.error("Não foi possível salvar os dados.", error);
    alert("Não foi possível salvar os dados neste computador. A alteração será cancelada.");
    try {
      data = await loadData();
      render();
    } catch (readError) {
      console.error("Também não foi possível recarregar os dados salvos.", readError);
      alert("Os dados não puderam ser recarregados. Feche e abra o aplicativo antes de continuar.");
    }
    return false;
  }
}

const byId = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const money = (value) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const number = (value, digits = 1) => Number(value).toLocaleString("pt-BR", { maximumFractionDigits: digits });
const todayISO = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const dateBR = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR") : "—";

byId("today").textContent = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });

document.querySelectorAll(".nav-link").forEach((button) => {
  button.addEventListener("click", () => showPage(button.dataset.page));
});
document.querySelectorAll("[data-navigate]").forEach((button) => {
  button.addEventListener("click", () => showPage(button.dataset.navigate));
});
document.querySelectorAll("[data-action]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.action === "new-sale") showPage("vendas");
    else if (button.dataset.action === "export-pdf") openReportPreview();
    else if (button.dataset.action === "print-cattle-stats") openCattleStatisticsPreview();
    else if (button.dataset.action === "refresh-cattle") fetchCattleData();
    else if (button.dataset.action === "refresh-slaughter") fetchSlaughterData();
    else openForm(button.dataset.action);
  });
});
byId("stock-search").addEventListener("input", renderStock);
byId("cattle-region-filter").addEventListener("change", renderCattle);
byId("cattle-year-filter").addEventListener("change", renderCattle);
byId("price-region-filter").addEventListener("change", renderPrices);
byId("dialog-form").addEventListener("submit", handleDialogSubmit);
byId("auth-form").addEventListener("submit", handleAuthSubmit);
byId("sale-product").addEventListener("change", updateSaleProduct);
byId("sale-kg").addEventListener("input", updateSaleTotal);
byId("sale-price").addEventListener("input", updateSaleTotal);
byId("sale-form").addEventListener("submit", handleSaleSubmit);
byId("dialog-fields").addEventListener("input", updateReceiptPreview);
byId("dialog-fields").addEventListener("click", (event) => {
  const action = event.target.closest("[data-receipt-action]");
  if (!action) return;
  if (action.dataset.receiptAction === "add") {
    const list = byId("receipt-animals-fields");
    const index = list.querySelectorAll(".receipt-animal").length;
    list.insertAdjacentHTML("beforeend", receiptAnimalFields(index));
    updateReceiptPreview();
  }
  if (action.dataset.receiptAction === "remove") {
    const list = byId("receipt-animals-fields");
    if (list.querySelectorAll(".receipt-animal").length <= 1) return;
    action.closest(".receipt-animal").remove();
    renumberReceiptAnimals();
    updateReceiptPreview();
  }
});
document.addEventListener("click", (event) => {
  const reportAction = event.target.closest("[data-report-action]");
  if (reportAction?.dataset.reportAction === "print") window.print();
  if (reportAction?.dataset.reportAction === "close") closeReportPreview();
  const action = event.target.closest("[data-row-action]");
  if (!action) return;
  if (action.dataset.rowAction === "movement") openForm("movement", action.dataset.id);
  if (action.dataset.rowAction === "delete-stock") deleteRecord("stock", action.dataset.id, "Excluir este corte e todo o seu histórico de movimentações?");
  if (action.dataset.rowAction === "delete-cattle") deleteRecord("cattle", action.dataset.id, "Excluir este dado do rebanho?");
  if (action.dataset.rowAction === "delete-price") deleteRecord("prices", action.dataset.id, "Excluir esta cotação?");
  if (action.dataset.rowAction === "delete-receipt") deleteRecord("receipts", action.dataset.id, "Excluir este recebimento e todos os pesos e valores dos bovinos registrados?");
  if (action.dataset.rowAction === "delete-sale") deleteSale(action.dataset.id);
});
document.addEventListener("change", (event) => {
  if (event.target.id === "include-quarterly-stats") {
    byId("quarterly-stats-section").hidden = !event.target.checked;
  }
});
document.addEventListener("input", (event) => {
  if (event.target.id === "report-observation-input") {
    const observation = byId("report-observation");
    const text = event.target.value.trim();
    observation.hidden = !text;
    observation.querySelector("p").textContent = text;
  }
});

function showPage(name) {
  activePage = name;
  document.querySelectorAll(".page").forEach((page) => page.classList.toggle("active", page.id === `page-${name}`));
  document.querySelectorAll(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.page === name));
  byId("breadcrumb-current").textContent = ({ inicio: "Visão geral", vendas: "Vendas", recebimentos: "Recebimentos", estoque: "Estoque", pecuaria: "Pecuária", precos: "Preços" })[name];
}

function render() {
  renderDashboard();
  renderSales();
  renderReceipts();
  renderStock();
  renderCattle();
  renderPrices();
}

function empty(message, detail, icon = "▤") {
  return `<div class="empty-state"><span class="empty-icon">${icon}</span><strong>${message}</strong>${detail}</div>`;
}

function renderDashboard() {
  const totalKg = data.stock.reduce((sum, item) => sum + Number(item.kg), 0);
  const low = data.stock.filter((item) => Number(item.kg) <= Number(item.minKg)).length;
  const latest = [...data.prices].sort((a, b) => b.date.localeCompare(a.date))[0];
  byId("summary-items").textContent = data.stock.length;
  byId("summary-weight").textContent = `${number(totalKg)} kg`;
  byId("summary-low").textContent = low;
  byId("summary-price").textContent = latest ? money(latest.value) : "—";
  byId("summary-price-meta").textContent = latest ? `${latest.region} · ${dateBR(latest.date)}` : "cadastre uma cotação";

  const recent = [...data.stock].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
  byId("dashboard-stock").innerHTML = recent.length ? `<div class="table-wrap"><table><thead><tr><th>CORTE</th><th>PESO</th><th>PREÇO / KG</th><th>STATUS</th></tr></thead><tbody>${recent.map(stockRow).join("")}</tbody></table></div>` : empty("Seu estoque está vazio", "Cadastre o primeiro corte para começar.");
  const cattleRecords = [...data.cattle, ...data.officialCattle];
  const cattleByRegion = REGIONS.map((region) => {
    const entries = cattleRecords.filter((record) => record.region === region);
    const latestYear = entries.reduce((year, record) => Math.max(year, Number(record.year)), 0);
    const latestEntries = entries.filter((record) => Number(record.year) === latestYear);
    const officialEntries = latestEntries.filter((record) => record.id?.startsWith("ibge-"));
    const selectedEntries = officialEntries.length ? officialEntries : latestEntries;
    const total = selectedEntries.reduce((sum, record) => sum + Number(record.heads), 0);
    return { region, year: latestYear, total, source: officialEntries.length ? "IBGE" : "manual" };
  }).filter((entry) => entry.year);
  byId("dashboard-regions").innerHTML = cattleByRegion.length ? `<div class="table-wrap"><table><thead><tr><th>REGIÃO</th><th>ANO</th><th>EFETIVO</th><th>FONTE</th></tr></thead><tbody>${cattleByRegion.map((entry) => `<tr><td><strong>${entry.region}</strong></td><td>${entry.year}</td><td>${number(entry.total, 0)} cabeças</td><td>${entry.source}</td></tr>`).join("")}</tbody></table></div>` : empty("Sem dados de rebanho", "Adicione registros com fonte e ano.", "♧");
}

function stockRow(item) {
  const isLow = Number(item.kg) <= Number(item.minKg);
  return `<tr><td><strong>${escapeHtml(item.name)}</strong></td><td class="quantity ${isLow ? "low" : ""}">${number(item.kg)} kg</td><td>${money(item.priceKg)}</td><td><span class="status ${isLow ? "low" : ""}">${isLow ? "Estoque baixo" : "Disponível"}</span></td></tr>`;
}

function renderStock() {
  const query = byId("stock-search").value.trim().toLocaleLowerCase("pt-BR");
  const items = data.stock.filter((item) => item.name.toLocaleLowerCase("pt-BR").includes(query));
  byId("stock-count-label").textContent = `${data.stock.length} ${data.stock.length === 1 ? "item" : "itens"}`;
  if (!items.length) {
    byId("stock-table").innerHTML = empty(data.stock.length ? "Nenhum corte encontrado" : "Nenhum corte cadastrado", data.stock.length ? "Tente outra busca." : "Use “Novo corte” para cadastrar seus produtos.");
    return;
  }
  byId("stock-table").innerHTML = `<div class="table-wrap"><table><thead><tr><th>CORTE</th><th>PESO DISPONÍVEL</th><th>PREÇO DE VENDA / KG</th><th>STATUS</th><th>AÇÕES</th></tr></thead><tbody>${items.map((item) => {
    const low = Number(item.kg) <= Number(item.minKg);
    return `<tr><td><strong>${escapeHtml(item.name)}</strong><span class="subtext">Mínimo: ${number(item.minKg)} kg</span></td><td class="quantity ${low ? "low" : ""}">${number(item.kg)} kg</td><td>${money(item.priceKg)}</td><td><span class="status ${low ? "low" : ""}">${low ? "Estoque baixo" : "Disponível"}</span></td><td><div class="row-actions"><button class="small-button" data-row-action="movement" data-id="${item.id}">＋ / − Peso</button><button class="small-button danger" data-row-action="delete-stock" data-id="${item.id}" aria-label="Excluir ${escapeHtml(item.name)}">Excluir</button></div></td></tr>`;
  }).join("")}</tbody></table></div>`;
}

function renderSales() {
  const select = byId("sale-product");
  const selected = select.value;
  const availableItems = data.stock.filter((item) => Number(item.kg) > 0);
  const placeholder = availableItems.length ? "Selecione um corte" : "Nenhum corte com estoque disponível";
  select.innerHTML = `<option value="">${placeholder}</option>${availableItems.map((item) => `<option value="${item.id}">${escapeHtml(item.name)} — ${number(item.kg)} kg disponíveis</option>`).join("")}`;
  if (availableItems.some((item) => item.id === selected)) select.value = selected;
  else if (select.value) select.value = "";
  updateSaleProduct();

  const sales = [...data.sales].sort((a, b) => b.date.localeCompare(a.date));
  byId("sales-table").innerHTML = sales.length ? `<div class="table-wrap"><table><thead><tr><th>DATA E HORA</th><th>CORTE</th><th>PESO</th><th>PREÇO / KG</th><th>TOTAL</th><th>AÇÃO</th></tr></thead><tbody>${sales.map((sale) => `<tr><td>${new Date(sale.date).toLocaleString("pt-BR")}</td><td><strong>${escapeHtml(sale.productName)}</strong></td><td>${number(sale.kg, 3)} kg</td><td>${money(sale.priceKg)}</td><td class="quantity">${money(sale.totalCents / 100)}</td><td><button class="small-button danger" data-row-action="delete-sale" data-id="${sale.id}" aria-label="Excluir venda de ${escapeHtml(sale.productName)}">Excluir</button></td></tr>`).join("")}</tbody></table></div>` : empty("Nenhuma venda registrada", "As vendas confirmadas aparecerão aqui.", "＄");
}

function renderReceipts() {
  const receipts = [...data.receipts].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.createdAt.localeCompare(a.createdAt));
  const animals = receipts.reduce((sum, receipt) => sum + receipt.animals.length, 0);
  const quarters = animals * 4;
  const totalKg = receipts.reduce((sum, receipt) => sum + Number(receipt.totalKg), 0);
  const pricedReceipts = receipts.map((receipt) => ({ receipt, totalCents: receiptPurchaseCents(receipt) })).filter((entry) => entry.totalCents !== null);
  const totalPurchaseCents = pricedReceipts.reduce((sum, entry) => sum + entry.totalCents, 0);
  byId("receipt-summary-animals").textContent = number(animals, 0);
  byId("receipt-summary-quarters").textContent = number(quarters, 0);
  byId("receipt-summary-weight").textContent = `${number(totalKg, 3)} kg`;
  byId("receipt-summary-cost").textContent = pricedReceipts.length ? money(totalPurchaseCents / 100) : "—";

  byId("receipts-table").innerHTML = receipts.length ? `<div class="table-wrap"><table><thead><tr><th>DATA DE CHEGADA</th><th>FORNECEDOR / LOTE</th><th>ANIMAIS / QUARTOS</th><th>DIANTEIRO</th><th>TRASEIRO</th><th>PESO TOTAL</th><th>CUSTO REGISTRADO</th><th>PESOS E PREÇOS POR ANIMAL</th><th>AÇÃO</th></tr></thead><tbody>${receipts.map((receipt) => {
    const details = receipt.animals.map((animal, index) => `<tr><td>Bovino ${index + 1}</td><td>${number(animal.front[0], 3)} kg</td><td>${number(animal.front[1], 3)} kg</td><td>${number(animal.hind[0], 3)} kg</td><td>${number(animal.hind[1], 3)} kg</td><td>${number(animal.frontKg, 3)} kg</td><td>${number(animal.hindKg, 3)} kg</td><td>${number(animal.totalKg, 3)} kg</td><td>${Number.isFinite(animal.arrobaPrice) ? money(animal.arrobaPrice) : "—"}</td><td>${Number.isSafeInteger(animal.purchaseValueCents) ? money(animal.purchaseValueCents / 100) : "—"}</td></tr>`).join("");
    const purchaseCents = receiptPurchaseCents(receipt);
    return `<tr><td><strong>${dateBR(receipt.receivedAt)}</strong></td><td>${escapeHtml(receipt.supplier || "—")}</td><td>${receipt.animals.length} · ${receipt.animals.length * 4} quartos</td><td>${number(receipt.frontKg, 3)} kg</td><td>${number(receipt.hindKg, 3)} kg</td><td class="quantity">${number(receipt.totalKg, 3)} kg</td><td class="quantity">${purchaseCents === null ? "—" : money(purchaseCents / 100)}</td><td><details class="receipt-details"><summary>Ver pesagens</summary><div class="table-wrap"><table><thead><tr><th>ANIMAL</th><th>DIANTEIRO 1</th><th>DIANTEIRO 2</th><th>TRASEIRO 1</th><th>TRASEIRO 2</th><th>TOTAL DIANT.</th><th>TOTAL TRAS.</th><th>TOTAL ANIMAL</th><th>PREÇO / ARROBA</th><th>VALOR ANIMAL</th></tr></thead><tbody>${details}</tbody></table></div></details></td><td><button class="small-button danger" data-row-action="delete-receipt" data-id="${receipt.id}" aria-label="Excluir recebimento de ${dateBR(receipt.receivedAt)}">Excluir</button></td></tr>`;
  }).join("")}</tbody></table></div>` : empty("Nenhum recebimento registrado", "Registre a chegada e os quatro pesos de cada animal.", "▣");
}

function slaughterCoverage(record) {
  const missing = [...new Set([...(record.headsMissingUfs || []), ...(record.weightMissingUfs || [])])];
  return `Cabeças: ${record.headsAvailableUfs}/${record.stateCount} UFs; peso: ${record.weightAvailableUfs}/${record.stateCount} UFs${missing.length ? ` · Sem dado: ${missing.join(", ")}` : ""}`;
}

function receiptPurchaseCents(receipt) {
  if (!receipt.animals.length || receipt.animals.some((animal) => !Number.isFinite(animal.arrobaPrice) || !Number.isSafeInteger(animal.purchaseValueCents))) return null;
  return receipt.animals.reduce((sum, animal) => sum + animal.purchaseValueCents, 0);
}

function receiptAnimalFields(index) {
  return `<article class="receipt-animal" data-receipt-animal="${index}">
    <div class="receipt-animal-heading"><strong>Bovino ${index + 1}</strong><button class="small-button danger" type="button" data-receipt-action="remove">Remover</button></div>
    <div class="form-grid">
      ${field(`quarter-${index}-front-1`, "Quarto dianteiro 1 (kg)", "number", { min: 0.001, step: "0.001" })}
      ${field(`quarter-${index}-front-2`, "Quarto dianteiro 2 (kg)", "number", { min: 0.001, step: "0.001" })}
      ${field(`quarter-${index}-hind-1`, "Quarto traseiro 1 (kg)", "number", { min: 0.001, step: "0.001" })}
      ${field(`quarter-${index}-hind-2`, "Quarto traseiro 2 (kg)", "number", { min: 0.001, step: "0.001" })}
      ${field(`quarter-${index}-arroba-price`, "Preço da arroba (R$)", "number", { min: 0.01, step: "0.01" })}
    </div>
    <p class="receipt-animal-total" data-receipt-total="${index}">Informe os quatro pesos e o preço da arroba.</p>
  </article>`;
}

function renumberReceiptAnimals() {
  document.querySelectorAll(".receipt-animal").forEach((animal, index) => {
    animal.dataset.receiptAnimal = index;
    animal.querySelector("strong").textContent = `Bovino ${index + 1}`;
    animal.querySelectorAll("input").forEach((input) => {
      const suffix = input.name.split("-").slice(2).join("-");
      input.id = `quarter-${index}-${suffix}`;
      input.name = input.id;
      input.previousElementSibling.htmlFor = input.id;
    });
    animal.querySelector(".receipt-animal-total").dataset.receiptTotal = index;
  });
}

function updateReceiptPreview() {
  const list = byId("receipt-animals-fields");
  if (!list) return;
  const animals = [...list.querySelectorAll(".receipt-animal")];
  let frontTotal = 0;
  let hindTotal = 0;
  let total = 0;
  let purchaseTotalCents = 0;
  let allPricesEntered = true;
  animals.forEach((animal, index) => {
    const values = [...animal.querySelectorAll("input")].map((input) => Number(input.value) || 0);
    const front = values[0] + values[1];
    const hind = values[2] + values[3];
    const animalTotal = front + hind;
    const arrobaPrice = values[4];
    const purchaseCents = Math.round((animalTotal / 15) * arrobaPrice * 100);
    frontTotal += front;
    hindTotal += hind;
    total += animalTotal;
    purchaseTotalCents += purchaseCents;
    allPricesEntered &&= arrobaPrice > 0;
    animal.querySelector(`[data-receipt-total="${index}"]`).textContent = `Dianteiro: ${number(front, 3)} kg · Traseiro: ${number(hind, 3)} kg · Total: ${number(animalTotal, 3)} kg · Arroba: ${arrobaPrice > 0 ? money(arrobaPrice) : "—"} · Valor: ${arrobaPrice > 0 ? money(purchaseCents / 100) : "—"}`;
  });
  byId("receipt-live-summary").textContent = `${animals.length} ${animals.length === 1 ? "animal" : "animais"} · ${animals.length * 4} quartos · Dianteiro: ${number(frontTotal, 3)} kg · Traseiro: ${number(hindTotal, 3)} kg · Total: ${number(total, 3)} kg · Custo estimado: ${allPricesEntered ? money(purchaseTotalCents / 100) : "preencha a arroba de cada animal"}`;
}

async function fetchCattleData() {
  const button = document.querySelector('[data-action="refresh-cattle"]');
  const status = byId("cattle-fetch-status");
  if (!window.brasa?.getOfficialCattle) {
    status.textContent = "A consulta do IBGE fica disponível no aplicativo desktop GCOW.";
    return;
  }
  button.disabled = true;
  button.textContent = "Consultando IBGE…";
  status.textContent = "Buscando os dados oficiais mais recentes na API do IBGE.";
  try {
    const result = await window.brasa.getOfficialCattle();
    if (!result || !Array.isArray(result.records) || result.records.length !== REGIONS.length) {
      throw new Error("A resposta do IBGE não trouxe dados válidos para todas as regiões.");
    }
    data.officialCattle = result.records.map((record) => ({
      ...record,
      id: `ibge-${record.region}-${record.year}`,
      source: "IBGE/PPM · SIDRA tabela 3939"
    }));
    data.officialCattleUpdatedAt = result.fetchedAt;
    if (!await persistData()) return;
    render();
    status.textContent = `Dados oficiais de ${result.year}, consultados em ${new Date(result.fetchedAt).toLocaleString("pt-BR")}. Fonte: IBGE/PPM (SIDRA tabela 3939).`;
  } catch (error) {
    console.error("Falha ao consultar o efetivo bovino no IBGE.", error);
    status.textContent = `Não foi possível atualizar o IBGE: ${error.message}. Os últimos dados salvos foram mantidos.`;
  } finally {
    button.disabled = false;
    button.innerHTML = "⟳ <span>Atualizar do IBGE</span>";
  }
}

async function fetchSlaughterData() {
  const button = document.querySelector('[data-action="refresh-slaughter"]');
  const status = byId("slaughter-fetch-status");
  if (!window.brasa?.getOfficialSlaughter) {
    status.textContent = "A consulta dos abates trimestrais fica disponível no aplicativo desktop GCOW.";
    return;
  }
  button.disabled = true;
  button.textContent = "Consultando…";
  status.textContent = "Buscando a série trimestral de abates na API do IBGE.";
  try {
    const result = await window.brasa.getOfficialSlaughter();
    const periods = new Set((result?.records || []).map((record) => record.period));
    if (!result || !Array.isArray(result.records) || periods.size === 0 || result.records.length !== periods.size * REGIONS.length) {
      throw new Error("A resposta do IBGE não trouxe dados regionais completos para os períodos.");
    }
    data.officialSlaughter = result.records.map((record) => ({
      ...record,
      id: `ibge-abate-${record.region}-${record.period}`,
      source: "IBGE · Pesquisa Trimestral do Abate · SIDRA tabela 1092"
    }));
    data.officialSlaughterUpdatedAt = result.fetchedAt;
    if (!await persistData()) return;
    render();
    const latest = result.records.reduce((period, record) => record.period > period ? record.period : period, "");
    const latestRecord = result.records.find((record) => record.period === latest);
    status.textContent = `Último período publicado: ${latestRecord.periodLabel}. Consulta em ${new Date(result.fetchedAt).toLocaleString("pt-BR")}. Fonte: IBGE/SIDRA 1092.`;
  } catch (error) {
    console.error("Falha ao consultar os abates bovinos no IBGE.", error);
    status.textContent = `Não foi possível atualizar os abates: ${error.message}. Os últimos dados salvos foram mantidos.`;
  } finally {
    button.disabled = false;
    button.innerHTML = "⟳ <span>Atualizar abates</span>";
  }
}

function updateSaleProduct() {
  const item = data.stock.find((entry) => entry.id === byId("sale-product").value);
  byId("sale-stock-hint").textContent = item
    ? `Disponível em estoque: ${number(item.kg, 3)} kg`
    : data.stock.some((entry) => Number(entry.kg) > 0)
      ? "Selecione um corte para ver o estoque disponível."
      : "Cadastre um corte e informe o peso inicial para ele aparecer nesta lista.";
  if (item) byId("sale-price").value = Number(item.priceKg).toFixed(2);
  else byId("sale-price").value = "";
  updateSaleTotal();
}

function updateSaleTotal() {
  const kg = Number(byId("sale-kg").value);
  const priceKg = Number(byId("sale-price").value);
  if (kg > 0 && priceKg > 0) {
    const cents = Math.round(kg * priceKg * 100);
    byId("sale-total").textContent = money(cents / 100);
    byId("sale-calculation").textContent = `${number(kg, 3)} kg × ${money(priceKg)} / kg`;
  } else {
    byId("sale-total").textContent = money(0);
    byId("sale-calculation").textContent = "Informe peso e preço para calcular.";
  }
}

async function handleSaleSubmit(event) {
  event.preventDefault();
  const error = byId("sale-error");
  error.textContent = "";
  const item = data.stock.find((entry) => entry.id === byId("sale-product").value);
  const kg = Number(byId("sale-kg").value);
  const priceKg = Number(byId("sale-price").value);

  if (!item) error.textContent = "Selecione um corte disponível.";
  else if (!Number.isFinite(kg) || kg <= 0) error.textContent = "Informe um peso maior que zero.";
  else if (Math.abs(kg * 1000 - Math.round(kg * 1000)) > 1e-7) error.textContent = "O peso pode ter no máximo três casas decimais.";
  else if (!Number.isFinite(priceKg) || priceKg <= 0) error.textContent = "Informe um preço por kg maior que zero.";
  else if (kg > Number(item.kg)) error.textContent = `Estoque insuficiente. Há ${number(item.kg, 3)} kg disponíveis.`;
  else {
    const totalCents = Math.round(kg * priceKg * 100);
    const sale = {
      id: crypto.randomUUID(),
      stockId: item.id,
      productName: item.name,
      kg,
      priceKg,
      totalCents,
      date: new Date().toISOString()
    };
    item.kg = Number((Number(item.kg) - kg).toFixed(3));
    item.updatedAt = sale.date;
    data.sales.push(sale);
    if (!await persistData()) return;
    byId("sale-form").reset();
    render();
  }
}

function reportSection(title, headers, rows, emptyMessage) {
  const body = rows.length
    ? `<table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table>`
    : `<p class="empty">${escapeHtml(emptyMessage)}</p>`;
  return `<section><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

function openReportPreview() {
  const sortedSales = [...data.sales].sort((a, b) => b.date.localeCompare(a.date));
  const sortedPrices = [...data.prices].sort((a, b) => b.date.localeCompare(a.date));
  const sortedCattle = [...data.officialCattle, ...data.cattle].sort((a, b) => Number(b.year) - Number(a.year));
  const sortedSlaughter = [...data.officialSlaughter].sort((a, b) => b.period.localeCompare(a.period) || REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region));
  const sortedMovements = [...data.movements].sort((a, b) => b.date.localeCompare(a.date));
  const receiptRows = [...data.receipts]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
    .flatMap((receipt) => receipt.animals.map((animal, index) => [
      dateBR(receipt.receivedAt),
      escapeHtml(receipt.supplier || "—"),
      escapeHtml(receipt.notes || "—"),
      `Bovino ${index + 1}`,
      `${number(animal.front[0], 3)} kg`,
      `${number(animal.front[1], 3)} kg`,
      `${number(animal.hind[0], 3)} kg`,
      `${number(animal.hind[1], 3)} kg`,
      `${number(animal.frontKg, 3)} kg`,
      `${number(animal.hindKg, 3)} kg`,
      `${number(animal.totalKg, 3)} kg`,
      Number.isFinite(animal.arrobaPrice) ? money(animal.arrobaPrice) : "—",
      Number.isSafeInteger(animal.purchaseValueCents) ? money(animal.purchaseValueCents / 100) : "—"
    ]));
  const html = `<div class="report-toolbar"><div><strong>Prévia do relatório</strong><span>Na impressão, escolha “Salvar como PDF”.</span></div><div><button class="button button-secondary" data-report-action="close">Voltar ao aplicativo</button><button class="button button-primary" data-report-action="print">Imprimir / salvar PDF</button></div></div>
  <div class="report-document"><header class="report-header"><h1 id="report-title">GCOW · Relatório de gestão</h1><p>Resumo de vendas, estoque, movimentações e indicadores cadastrados.</p><p class="report-meta">Gerado em ${new Date().toLocaleString("pt-BR")} · Dados locais deste dispositivo</p></header>
    <div class="report-summary"><div><span>Cortes cadastrados</span><strong>${data.stock.length}</strong></div><div><span>Peso total em estoque</span><strong>${number(data.stock.reduce((sum, item) => sum + Number(item.kg), 0), 3)} kg</strong></div><div><span>Vendas registradas</span><strong>${money(sortedSales.reduce((sum, sale) => sum + sale.totalCents, 0) / 100)}</strong></div></div>
    ${reportSection("Vendas registradas", ["Data e hora", "Corte", "Peso", "Preço / kg", "Total"], sortedSales.map((sale) => [new Date(sale.date).toLocaleString("pt-BR"), escapeHtml(sale.productName), `${number(sale.kg, 3)} kg`, money(sale.priceKg), money(sale.totalCents / 100)]), "Nenhuma venda registrada.")}
    ${reportSection("Estoque atual", ["Corte", "Peso disponível", "Estoque mínimo", "Preço de venda / kg", "Status"], data.stock.map((item) => [escapeHtml(item.name), `${number(item.kg, 3)} kg`, `${number(item.minKg, 3)} kg`, money(item.priceKg), Number(item.kg) <= Number(item.minKg) ? "Estoque baixo" : "Disponível"]), "Nenhum corte cadastrado.")}
    ${reportSection("Recebimentos de carcaças", ["Data de chegada", "Fornecedor / lote", "Observações", "Animal", "Dianteiro 1", "Dianteiro 2", "Traseiro 1", "Traseiro 2", "Peso dianteiro", "Peso traseiro", "Peso total", "Preço / arroba", "Valor do animal"], receiptRows, "Nenhum recebimento de carcaças registrado.")}
    ${reportSection("Movimentações de estoque", ["Data e hora", "Corte", "Tipo", "Peso", "Observação"], sortedMovements.map((movement) => {
      const item = data.stock.find((entry) => entry.id === movement.stockId);
      return [new Date(movement.date).toLocaleString("pt-BR"), escapeHtml(item?.name || "Corte excluído"), escapeHtml(movement.type), `${number(movement.kg, 3)} kg`, escapeHtml(movement.note || "—")];
    }), "Nenhuma movimentação registrada.")}
    ${reportSection("Efetivo bovino (IBGE e dados manuais)", ["Região", "Ano", "Cabeças", "Fonte"], sortedCattle.map((record) => [escapeHtml(record.region), String(record.year), number(record.heads, 0), escapeHtml(record.source)]), "Nenhum dado de rebanho cadastrado.")}
    ${reportSection("Abates bovinos trimestrais (IBGE/SIDRA 1092)", ["Trimestre", "Região", "Animais abatidos", "Peso das carcaças", "Cobertura publicada"], sortedSlaughter.map((record) => [escapeHtml(record.periodLabel), escapeHtml(record.region), number(record.heads, 0), `${number(record.carcassWeightKg, 0)} kg`, escapeHtml(slaughterCoverage(record))]), "Nenhuma estatística trimestral de abate registrada.")}
    ${reportSection("Cotações da arroba", ["Data", "Região", "Valor / arroba", "Fonte"], sortedPrices.map((record) => [dateBR(record.date), escapeHtml(record.region), money(record.value), escapeHtml(record.source)]), "Nenhuma cotação registrada.")}
    <p class="report-meta report-disclaimer">Este relatório reúne dados locais e, quando disponíveis, séries oficiais do IBGE com a data da última consulta. Cotações e registros manuais dependem das fontes e datas informadas pelo usuário.</p></div>`;
  byId("report-preview").innerHTML = html;
  byId("app-shell").hidden = true;
  byId("report-preview").hidden = false;
  window.scrollTo(0, 0);
}

function closeReportPreview() {
  byId("report-preview").hidden = true;
  byId("app-shell").hidden = false;
}

function refreshFilters() {
  const regionFilter = byId("cattle-region-filter");
  const yearFilter = byId("cattle-year-filter");
  const priceFilter = byId("price-region-filter");
  const previousRegion = regionFilter.value;
  const previousYear = yearFilter.value;
  const previousPriceRegion = priceFilter.value;
  regionFilter.innerHTML = `<option value="">Todas as regiões</option>${REGIONS.map((region) => `<option>${region}</option>`).join("")}`;
  priceFilter.innerHTML = `<option value="">Todas as regiões</option>${REGIONS.map((region) => `<option>${region}</option>`).join("")}`;
  const years = [...new Set([...data.cattle, ...data.officialCattle, ...data.officialSlaughter].map((record) => String(record.year)))].sort((a, b) => b.localeCompare(a));
  yearFilter.innerHTML = `<option value="">Todos os anos</option>${years.map((year) => `<option>${year}</option>`).join("")}`;
  regionFilter.value = previousRegion;
  yearFilter.value = previousYear;
  priceFilter.value = previousPriceRegion;
}

function renderCattle() {
  refreshFilters();
  const region = byId("cattle-region-filter").value;
  const year = byId("cattle-year-filter").value;
  const records = [...data.officialCattle, ...data.cattle]
    .filter((record) => (!region || record.region === region) && (!year || String(record.year) === year))
    .sort((a, b) => Number(b.year) - Number(a.year) || REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region));
  byId("cattle-table").innerHTML = records.length ? `<div class="table-wrap"><table><thead><tr><th>REGIÃO</th><th>ANO</th><th>CABEÇAS</th><th>FONTE</th><th></th></tr></thead><tbody>${records.map((record) => `<tr><td><strong>${escapeHtml(record.region)}</strong></td><td>${record.year}</td><td>${number(record.heads, 0)}</td><td>${escapeHtml(record.source)}</td><td>${record.id.startsWith("ibge-") ? '<span class="source-tag">Oficial</span>' : `<button class="small-button danger" data-row-action="delete-cattle" data-id="${record.id}">Excluir</button>`}</td></tr>`).join("")}</tbody></table></div>` : empty("Nenhum dado para exibir", "Atualize os dados do IBGE ou registre um valor com região, ano e fonte.", "♧");

  const slaughterRecords = data.officialSlaughter
    .filter((record) => (!region || record.region === region) && (!year || String(record.year) === year))
    .sort((a, b) => b.period.localeCompare(a.period) || REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region));
  byId("slaughter-table").innerHTML = slaughterRecords.length ? `<div class="table-wrap"><table><thead><tr><th>TRIMESTRE</th><th>REGIÃO</th><th>ANIMAIS ABATIDOS</th><th>PESO DE CARCAÇAS</th><th>COBERTURA PUBLICADA</th></tr></thead><tbody>${slaughterRecords.map((record) => {
    const coverage = `Cabeças: ${record.headsAvailableUfs}/${record.stateCount} UFs · Peso: ${record.weightAvailableUfs}/${record.stateCount} UFs`;
    const missing = [...new Set([...(record.headsMissingUfs || []), ...(record.weightMissingUfs || [])])];
    return `<tr><td>${escapeHtml(record.periodLabel)}</td><td><strong>${escapeHtml(record.region)}</strong></td><td>${number(record.heads, 0)} ${record.headsAvailableUfs < record.stateCount ? '<span class="source-tag">parcial</span>' : ""}</td><td>${number(record.carcassWeightKg, 0)} kg ${record.weightAvailableUfs < record.stateCount ? '<span class="source-tag">parcial</span>' : ""}</td><td title="${escapeHtml(missing.length ? `Sem dado: ${missing.join(", ")}` : "Todas as UFs da região publicaram dados.")}">${coverage}</td></tr>`;
  }).join("")}</tbody></table></div>` : empty("Nenhum dado trimestral disponível", "Atualize a série de abates do IBGE para carregar os períodos publicados.", "▤");
}

function openCattleStatisticsPreview() {
  const region = byId("cattle-region-filter").value;
  const year = byId("cattle-year-filter").value;
  const cattleRows = [...data.officialCattle, ...data.cattle]
    .filter((record) => (!region || record.region === region) && (!year || String(record.year) === year))
    .sort((a, b) => Number(b.year) - Number(a.year) || REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region))
    .map((record) => [escapeHtml(record.region), String(record.year), number(record.heads, 0), escapeHtml(record.source)]);
  const slaughterRows = data.officialSlaughter
    .filter((record) => (!region || record.region === region) && (!year || String(record.year) === year))
    .sort((a, b) => b.period.localeCompare(a.period) || REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region))
    .map((record) => [
      escapeHtml(record.periodLabel),
      escapeHtml(record.region),
      number(record.heads, 0),
      `${number(record.carcassWeightKg, 0)} kg`,
      escapeHtml(slaughterCoverage(record))
    ]);
  const filterLabel = [region || "Todas as regiões", year || "Todos os anos"].join(" · ");
  const cattleUpdated = data.officialCattleUpdatedAt ? new Date(data.officialCattleUpdatedAt).toLocaleString("pt-BR") : "sem consulta oficial salva";
  const slaughterUpdated = data.officialSlaughterUpdatedAt ? new Date(data.officialSlaughterUpdatedAt).toLocaleString("pt-BR") : "sem consulta oficial salva";
  const html = `<div class="report-toolbar"><div><strong>Estatísticas da pecuária</strong><span>Imprima ou escolha “Salvar como PDF”.</span></div><div><button class="button button-secondary" data-report-action="close">Voltar ao aplicativo</button><button class="button button-primary" data-report-action="print">Imprimir / salvar PDF</button></div></div>
    <div class="report-settings">
      <label class="report-checkbox"><input id="include-quarterly-stats" type="checkbox" checked> Incluir estatísticas trimestrais de abate</label>
      <div class="report-observation-field"><label for="report-observation-input">Observação para imprimir (opcional)</label><textarea id="report-observation-input" maxlength="1000" rows="3" placeholder="Escreva uma observação para aparecer no relatório"></textarea><small>Máximo de 1.000 caracteres.</small></div>
    </div>
    <div class="report-document"><header class="report-header"><h1 id="report-title">GCOW · Estatísticas da pecuária</h1><p>Filtros: ${escapeHtml(filterLabel)}</p><p class="report-meta">Gerado em ${new Date().toLocaleString("pt-BR")} · IBGE/PPM consultado em ${escapeHtml(cattleUpdated)} · IBGE/Abates consultado em ${escapeHtml(slaughterUpdated)}</p></header>
    ${reportSection("Efetivo de bovinos vivos (anual)", ["Região", "Ano", "Cabeças", "Fonte"], cattleRows, "Nenhum efetivo anual disponível para os filtros selecionados.")}
    <div id="quarterly-stats-section">${reportSection("Animais abatidos e peso das carcaças (trimestral)", ["Trimestre", "Região", "Cabeças abatidas", "Peso de carcaças", "Cobertura publicada"], slaughterRows, "Nenhuma estatística trimestral disponível para os filtros selecionados.")}</div>
    <section class="report-observation" id="report-observation" hidden><h2>Observações</h2><p></p></section>
    <p class="report-meta report-disclaimer">Abates não são efetivo do rebanho. Os totais trimestrais regionais somam apenas as UFs com dados publicados; a cobertura informa quantas UFs contribuíram. Valores suprimidos pelo IBGE não foram tratados como zero.</p></div>`;
  byId("report-preview").innerHTML = html;
  byId("app-shell").hidden = true;
  byId("report-preview").hidden = false;
  window.scrollTo(0, 0);
}

function renderPrices() {
  refreshFilters();
  const region = byId("price-region-filter").value;
  const records = data.prices.filter((record) => !region || record.region === region).sort((a, b) => b.date.localeCompare(a.date));
  byId("price-table").innerHTML = records.length ? `<div class="table-wrap"><table><thead><tr><th>DATA</th><th>REGIÃO</th><th>VALOR / ARROBA</th><th>FONTE</th><th></th></tr></thead><tbody>${records.map((record) => `<tr><td>${dateBR(record.date)}</td><td><strong>${record.region}</strong></td><td class="quantity">${money(record.value)}</td><td>${escapeHtml(record.source)}</td><td><button class="small-button danger" data-row-action="delete-price" data-id="${record.id}">Excluir</button></td></tr>`).join("")}</tbody></table></div>` : empty("Nenhuma cotação registrada", "Adicione o valor da arroba com a data e a fonte.", "↗");
}

function field(name, label, type = "text", options = {}) {
  const required = options.required === false ? "" : "required";
  const min = options.min !== undefined ? `min="${options.min}"` : "";
  const step = options.step ? `step="${options.step}"` : "";
  const list = options.list ? `list="${options.list}"` : "";
  const hint = options.hint ? `<small>${options.hint}</small>` : "";
  const full = options.full ? " full" : "";
  if (type === "select") {
    return `<div class="field${full}"><label for="${name}">${label}</label><select name="${name}" id="${name}" ${required}>${options.values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}</select>${hint}</div>`;
  }
  return `<div class="field${full}"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" ${required} ${min} ${step} ${list} ${options.max ? `max="${options.max}"` : ""} ${options.default !== undefined ? `value="${options.default}"` : ""} ${options.placeholder ? `placeholder="${options.placeholder}"` : ""}>${hint}</div>`;
}

function openForm(action, id) {
  const templates = {
    "add-stock": {
      eyebrow: "CADASTRO DE PRODUTO", title: "Novo corte", submit: "Cadastrar corte",
      fields: `<div class="form-grid">${field("name", "Nome do corte", "text", { full: true, list: "cut-suggestions", placeholder: "Escolha uma sugestão ou digite outro corte", hint: "Você pode escrever qualquer nome, como carne de pescoço ou um corte próprio."})}<datalist id="cut-suggestions">${COMMON_CUTS.map((cut) => `<option value="${escapeHtml(cut)}">`).join("")}</datalist>${field("kg", "Peso disponível (kg)", "number", { min: 0, step: "0.001", hint: "Peso inicial informado pela balança."})}${field("minKg", "Avisar estoque baixo (kg)", "number", { min: 0, step: "0.001"})}${field("priceKg", "Preço de venda (R$/kg)", "number", { min: 0, step: "0.01", full: true})}</div>`
    },
    "add-cattle": {
      eyebrow: "DADO DE REBANHO", title: "Registrar efetivo bovino", submit: "Salvar dado",
      fields: `<div class="form-grid">${field("region", "Região", "select", { values: REGIONS})}${field("year", "Ano de referência", "number", { min: 1900, max: 2100, step: "1", default: new Date().getFullYear()})}${field("heads", "Quantidade de cabeças", "number", { min: 0, step: "1", full: true})}${field("source", "Fonte do dado", "text", { full: true, placeholder: "Ex.: IBGE — Pesquisa da Pecuária Municipal"})}</div>`
    },
    "add-price": {
      eyebrow: "COTAÇÃO DE MERCADO", title: "Registrar preço da arroba", submit: "Salvar cotação",
      fields: `<div class="form-grid">${field("region", "Região", "select", { values: REGIONS})}${field("date", "Data da cotação", "date", { default: todayISO()})}${field("value", "Valor por arroba (R$)", "number", { min: 0, step: "0.01", full: true})}${field("source", "Fonte", "text", { full: true, placeholder: "Ex.: indicador, cooperativa ou fornecedor"})}</div>`
    },
    "add-receipt": {
      eyebrow: "RECEBIMENTO DE CARCAÇAS", title: "Registrar chegada", submit: "Salvar recebimento",
      fields: `<div class="form-grid">${field("receivedAt", "Data da chegada", "date", { default: todayISO()})}${field("supplier", "Fornecedor / frigorífico", "text", { required: false, placeholder: "Opcional"})}${field("notes", "Observações do lote", "text", { full: true, required: false, placeholder: "Ex.: nota fiscal, placa ou identificação do lote"})}</div>
        <div class="receipt-modal-heading"><div><strong>Animais, pesos dos quartos e preço</strong><small>Informe o preço da arroba para cada bovino. O custo é calculado por peso total ÷ 15 × preço da arroba.</small></div><button class="small-button" type="button" data-receipt-action="add">＋ Adicionar bovino</button></div>
        <div id="receipt-animals-fields">${receiptAnimalFields(0)}</div>
        <p class="receipt-live-summary" id="receipt-live-summary">1 animal · 4 quartos · Dianteiro: 0 kg · Traseiro: 0 kg · Total: 0 kg</p>`
    }
  };
  let template = templates[action];
  if (action === "movement") {
    const item = data.stock.find((entry) => entry.id === id);
    if (!item) return;
    template = {
      eyebrow: "MOVIMENTAÇÃO DE ESTOQUE", title: item.name, submit: "Registrar movimento",
      fields: `<p class="muted movement-current">Disponível agora: <strong>${number(item.kg)} kg</strong></p><div class="form-grid">${field("movementType", "Tipo", "select", { values: ["Entrada", "Saída"]})}${field("kg", "Peso (kg)", "number", { min: 0.001, step: "0.001", hint: "Digite o peso mostrado pela balança."})}${field("note", "Observação", "text", { full: true, required: false, placeholder: "Ex.: recebimento do fornecedor"})}</div>`
    };
  }
  if (!template) return;
  byId("dialog-eyebrow").textContent = template.eyebrow;
  byId("dialog-title").textContent = template.title;
  byId("dialog-fields").innerHTML = template.fields;
  byId("dialog-submit").textContent = template.submit;
  byId("form-error").textContent = "";
  byId("dialog-form").dataset.action = action;
  byId("dialog-form").dataset.id = id || "";
  byId("app-dialog").showModal();
}

async function handleDialogSubmit(event) {
  if (event.submitter?.value !== "save") return;
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form).entries());
  const action = form.dataset.action;
  let error = "";
  if (action === "add-stock") {
    const name = values.name.trim();
    if (!name) error = "Informe o nome do corte.";
    else data.stock.push({ id: crypto.randomUUID(), name, kg: Number(values.kg), minKg: Number(values.minKg), priceKg: Number(values.priceKg), updatedAt: new Date().toISOString() });
  } else if (action === "add-receipt") {
    const animalCards = [...byId("receipt-animals-fields").querySelectorAll(".receipt-animal")];
    const animals = animalCards.map((card) => {
      const inputs = [...card.querySelectorAll("input")];
      const quarters = inputs.slice(0, 4).map((input) => Number(input.value));
      const arrobaPrice = Number(inputs[4].value);
      const frontKg = Number((quarters[0] + quarters[1]).toFixed(3));
      const hindKg = Number((quarters[2] + quarters[3]).toFixed(3));
      const totalKg = Number((frontKg + hindKg).toFixed(3));
      return {
        front: quarters.slice(0, 2),
        hind: quarters.slice(2, 4),
        frontKg,
        hindKg,
        totalKg,
        arrobaPrice,
        purchaseValueCents: Math.round((totalKg / 15) * arrobaPrice * 100)
      };
    });
    const invalidAnimalWeights = animalCards.some((card) => [...card.querySelectorAll("input")].slice(0, 4).some((input) => {
      const weight = Number(input.value);
      return !Number.isFinite(weight) || weight <= 0 || Math.abs(weight * 1000 - Math.round(weight * 1000)) > 1e-7;
    }));
    const invalidArrobaPrice = animalCards.some((card) => {
      const price = Number(card.querySelectorAll("input")[4].value);
      return !Number.isFinite(price) || price <= 0 || Math.abs(price * 100 - Math.round(price * 100)) > 1e-7;
    });
    if (!animals.length) error = "Adicione pelo menos um bovino ao recebimento.";
    else if (invalidAnimalWeights) error = "Informe os quatro pesos de cada bovino, maiores que zero e com até três casas decimais.";
    else if (invalidArrobaPrice) error = "Informe o preço da arroba de cada bovino, maior que zero e com até duas casas decimais.";
    else {
      data.receipts.push({
        id: crypto.randomUUID(),
        receivedAt: values.receivedAt,
        supplier: values.supplier.trim(),
        notes: values.notes.trim(),
        animals,
        frontKg: Number(animals.reduce((sum, animal) => sum + animal.frontKg, 0).toFixed(3)),
        hindKg: Number(animals.reduce((sum, animal) => sum + animal.hindKg, 0).toFixed(3)),
        totalKg: Number(animals.reduce((sum, animal) => sum + animal.totalKg, 0).toFixed(3)),
        purchaseValueCents: animals.reduce((sum, animal) => sum + animal.purchaseValueCents, 0),
        createdAt: new Date().toISOString()
      });
    }
  } else if (action === "movement") {
    const item = data.stock.find((entry) => entry.id === form.dataset.id);
    const kg = Number(values.kg);
    if (values.movementType === "Saída" && kg > Number(item.kg)) error = "A saída não pode ser maior que o peso disponível.";
    else {
      item.kg = Number((Number(item.kg) + (values.movementType === "Entrada" ? kg : -kg)).toFixed(3));
      item.updatedAt = new Date().toISOString();
      data.movements.push({ id: crypto.randomUUID(), stockId: item.id, type: values.movementType, kg, note: values.note.trim(), date: new Date().toISOString() });
    }
  } else if (action === "add-cattle") {
    if ([...data.cattle, ...data.officialCattle].some((record) => record.region === values.region && String(record.year) === values.year)) error = "Já existe um registro para essa região e ano, incluindo dados oficiais do IBGE.";
    else data.cattle.push({ id: crypto.randomUUID(), region: values.region, year: Number(values.year), heads: Number(values.heads), source: values.source.trim() });
  } else if (action === "add-price") {
    data.prices.push({ id: crypto.randomUUID(), region: values.region, date: values.date, value: Number(values.value), source: values.source.trim() });
  }
  if (error) {
    byId("form-error").textContent = error;
    return;
  }
  if (!await persistData()) return;
  byId("app-dialog").close();
  form.reset();
  render();
}

async function deleteRecord(collection, id, message) {
  if (!confirm(message)) return;
  data[collection] = data[collection].filter((record) => record.id !== id);
  if (collection === "stock") data.movements = data.movements.filter((record) => record.stockId !== id);
  if (!await persistData()) return;
  render();
}

async function deleteSale(id) {
  const sale = data.sales.find((record) => record.id === id);
  if (!sale) return;
  const stockItem = data.stock.find((item) => item.id === sale.stockId);
  const stockMessage = stockItem
    ? ` Os ${number(sale.kg, 3)} kg serão devolvidos ao estoque de ${stockItem.name}.`
    : " O corte não está mais cadastrado; o estoque não será ajustado.";
  if (!confirm(`Excluir esta venda de ${sale.productName}?${stockMessage}`)) return;

  data.sales = data.sales.filter((record) => record.id !== id);
  if (stockItem) {
    const date = new Date().toISOString();
    stockItem.kg = Number((Number(stockItem.kg) + Number(sale.kg)).toFixed(3));
    stockItem.updatedAt = date;
    data.movements.push({
      id: crypto.randomUUID(),
      stockId: stockItem.id,
      type: "Entrada",
      kg: Number(sale.kg),
      note: `Estorno da venda cancelada: ${sale.productName}`,
      date
    });
  }
  if (!await persistData()) return;
  render();
}

function showAuthenticationScreen(mode) {
  authMode = mode;
  const isSetup = mode === "setup";
  byId("auth-screen").hidden = false;
  byId("app-shell").hidden = true;
  byId("auth-title").textContent = isSetup ? "Criar conta de administrador" : "Entrar no GCOW";
  byId("auth-description").textContent = isSetup
    ? "No primeiro acesso, crie a conta local do administrador com um CPF válido e uma senha numérica de 8 dígitos."
    : "Informe o CPF e a senha de 8 dígitos cadastrados neste computador.";
  byId("auth-confirm-field").hidden = !isSetup;
  byId("auth-password-confirm").required = isSetup;
  byId("auth-password").autocomplete = isSetup ? "new-password" : "current-password";
  byId("auth-submit").textContent = isSetup ? "Criar conta e entrar" : "Entrar";
  byId("auth-error").textContent = "";
  byId("auth-form").reset();
  document.body.classList.remove("app-loading");
  byId("auth-cpf").focus();
}

function showStartupError(error) {
  console.error("O aplicativo não conseguiu iniciar.", error);
  document.body.innerHTML = `<main class="startup-error"><h1>Não foi possível abrir o GCOW</h1><p>${escapeHtml(error.message)}</p><p>Feche o aplicativo e tente novamente. Os dados originais não foram alterados.</p></main>`;
}

async function loadAuthenticatedApp() {
  data = await loadData();
  render();
  byId("auth-screen").hidden = true;
  byId("app-shell").hidden = false;
  document.body.classList.remove("app-loading");
  fetchCattleData();
  fetchSlaughterData();
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const error = byId("auth-error");
  const button = byId("auth-submit");
  const cpf = byId("auth-cpf").value;
  const password = byId("auth-password").value;
  error.textContent = "";
  if (authMode === "setup" && password !== byId("auth-password-confirm").value) {
    error.textContent = "As senhas não conferem.";
    return;
  }

  button.disabled = true;
  button.textContent = authMode === "setup" ? "Criando conta…" : "Verificando…";
  try {
    const result = authMode === "setup"
      ? await window.brasa.createAccount({ cpf, password })
      : await window.brasa.login({ cpf, password });
    if (!result.authenticated) {
      error.textContent = "CPF ou senha inválidos.";
      return;
    }
    try {
      await loadAuthenticatedApp();
    } catch (loadError) {
      showStartupError(loadError);
    }
  } catch (authError) {
    error.textContent = authError.message;
  } finally {
    if (byId("auth-submit")) {
      button.disabled = false;
      button.textContent = authMode === "setup" ? "Criar conta e entrar" : "Entrar";
    }
  }
}

async function initializeApp() {
  try {
    if (!window.brasa?.getAuthStatus) throw new Error("A autenticação só está disponível no aplicativo desktop GCOW.");
    const status = await window.brasa.getAuthStatus();
    if (status.authenticated) await loadAuthenticatedApp();
    else showAuthenticationScreen(status.setupRequired ? "setup" : "login");
  } catch (error) {
    showStartupError(error);
  }
}

initializeApp();
