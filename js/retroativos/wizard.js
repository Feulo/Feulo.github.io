(function () {
    "use strict";

    const Data = window.RemuneracaoData;
    const Core = window.CalcRetroativos;
    const Judiciais = window.ServicosJudiciais;
    const Descontos = window.DescontosHistoricos;

    const RUBRICAS = [
        { id: "vb", nome: "Vencimento básico" },
        { id: "pp", nome: "Prêmio de produtividade" },
        { id: "pl", nome: "Pró-labore" },
        { id: "quinquenio", nome: "Quinquênio" },
        { id: "sextaParte", nome: "Sexta-parte" },
        { id: "pr", nome: "Participação nos resultados (PR)" },
        {
            id: "atin",
            nome: "ATIN / Nos Conformes — líquido e extra teto (300 UFESPs)",
            sujeitaTeto: false,
            tributavel: false,
            liquida: true,
            proporcional: false
        },
        {
            id: "adicionalTransporte",
            nome: "Adicional de transporte — indenizatório (1.710 cotas)",
            sujeitaTeto: false,
            tributavel: false,
            liquida: true,
            proporcional: false
        }
    ];

    const GRUPOS_FUNCOES = [
        { nome: "Fiscalização Direta (Sem Função)", ids: [39] },
        { nome: "Interno - TI", ids: [57] },
        { nome: "Direção e Chefia", ids: [1, 3, 5, 7, 10, 16, 19, 30, 43, 44] },
        { nome: "Assessoria", ids: [2, 6, 8, 11, 17, 26, 29, 45, 47, 51] },
        { nome: "Assistência", ids: [13, 14, 22, 23, 31, 34] },
        { nome: "Consultoria", ids: [24, 32, 35, 48] },
        { nome: "Corregedoria", ids: [4, 9, 15] },
        { nome: "Fiscalização (Chefia)", ids: [25, 28] },
        { nome: "Julgamento", ids: [12, 18, 20, 37, 38] },
        { nome: "Representação", ids: [21, 27, 33, 36] }
    ];

    const FUNCOES_RESTRITAS_AFR_I = new Set([
        1, 3, 4, 5, 7, 9, 10, 15, 16, 19, 20, 21, 28, 43, 44
    ]);

    const VERBAS_PADRAO = [
        ...RUBRICAS,
        { id: "insalubridade", nome: "Insalubridade / periculosidade", personalizada: true }
    ];

    const ROTULOS_CASO = {
        "turma-2026-ti": "Turma 2026 — TI",
        "turma-2026-gt": "Turma 2026 — GT",
        personalizado: "Período personalizado"
    };

    const estado = {
        passo: 1,
        competencias: [],
        overrides: {},
        rubricasRecebidasPorCompetencia: {},
        casoPadrao: "",
        personalizadas: [],
        proximoId: 1,
        resultado: null,
        origemResultado: 1,
        visitouPerfil: false,
        conferenciaRenderizada: false
    };

    const porId = (id) => document.getElementById(id);
    const moeda = (centavos) => Core.deCentavos(centavos).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
    const numero = (centavos) => Core.deCentavos(centavos).toFixed(2);

    function escapar(texto) {
        return String(texto ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#39;");
    }

    function mostrarErro(mensagem) {
        const alerta = porId("mensagemErro");
        alerta.textContent = mensagem;
        alerta.classList.remove("d-none");
        alerta.focus();
    }

    function limparErro() {
        porId("mensagemErro").classList.add("d-none");
    }

    function perfilNaCompetencia(competencia) {
        const inicio = porId("dataInicio").value.split("-").map(Number);
        const [ano, mes] = competencia.split("-").map(Number);
        const anosDecorridos = Math.max(0, ano - inicio[0] - (mes < inicio[1] ? 1 : 0));
        return {
            cargo: Number(porId("cargoRetro").value),
            funcaoId: Number(porId("funcaoRetro").value),
            tempoServico: Number(porId("tempoServicoRetro").value) + anosDecorridos,
            icm: Number(porId("icmRetro").value)
        };
    }

    function valoresPerfil(competencia) {
        const valores = Data.calcularRubricasPerfil(perfilNaCompetencia(competencia), competencia);
        return Object.fromEntries(RUBRICAS.map((rubrica) => [
            rubrica.id,
            {
                nome: rubrica.nome,
                valorCentavos: Core.paraCentavos(valores[rubrica.id]),
                sujeitaTeto: rubrica.sujeitaTeto !== false,
                tributavel: rubrica.tributavel !== false,
                liquida: rubrica.liquida === true,
                proporcional: rubrica.proporcional !== false,
                pagamentoMesSeguinte: rubrica.id === "pp" && Number(porId("funcaoRetro").value) === 39
            }
        ]));
    }

    function rubricasRecebidasSelecionadas(competencia) {
        if (competencia && estado.rubricasRecebidasPorCompetencia[competencia]) {
            return estado.rubricasRecebidasPorCompetencia[competencia];
        }
        return RUBRICAS
            .filter((rubrica) => porId(`recebida-${rubrica.id}`).checked)
            .map((rubrica) => rubrica.id);
    }

    function renderFuncoes() {
        const porFuncao = new Map(Data.FUNCOES.map((item) => [item.id, item]));
        porId("funcaoRetro").innerHTML = GRUPOS_FUNCOES.map((grupo) => `
            <optgroup label="${escapar(grupo.nome)}">
                ${grupo.ids.map((id) => {
                    const item = porFuncao.get(id);
                    return item
                        ? `<option value="${item.id}" ${item.id === 39 ? "selected" : ""}>${escapar(item.nome)}</option>`
                        : "";
                }).join("")}
            </optgroup>`).join("");
        filtrarFuncoesPorCargo();
    }

    function filtrarFuncoesPorCargo() {
        const cargoInicial = porId("cargoRetro").value === "1";
        Array.from(porId("funcaoRetro").options).forEach((option) => {
            const restrita = FUNCOES_RESTRITAS_AFR_I.has(Number(option.value));
            option.disabled = cargoInicial && restrita;
            option.hidden = cargoInicial && restrita;
        });
        if (porId("funcaoRetro").selectedOptions[0]?.disabled) {
            porId("funcaoRetro").value = "39";
        }
    }

    const RECEBIDAS_INICIAIS = ["vb", "atin"];

    function marcarRubricasRecebidas(ids) {
        const marcadas = new Set(ids);
        RUBRICAS.forEach((rubrica) => {
            const campo = porId(`recebida-${rubrica.id}`);
            if (campo) campo.checked = marcadas.has(rubrica.id);
        });
    }

    function renderRubricasRecebidas() {
        porId("rubricasRecebidas").innerHTML = RUBRICAS.map((rubrica) => `
            <label class="check-tile form-check" for="recebida-${rubrica.id}">
                <input class="form-check-input" id="recebida-${rubrica.id}" type="checkbox"${RECEBIDAS_INICIAIS.includes(rubrica.id) ? " checked" : ""}>
                <span class="form-check-label">${escapar(rubrica.nome)}</span>
            </label>
        `).join("");
    }

    function marcarVerbaDevida(id, inicio, fim, ativa) {
        const ativaCampo = porId(`devida-${id}-ativa`);
        const inicioCampo = porId(`devida-${id}-inicio`);
        const fimCampo = porId(`devida-${id}-fim`);
        if (ativaCampo && ativa !== undefined) ativaCampo.checked = ativa;
        if (inicioCampo && inicio) inicioCampo.value = inicio;
        if (fimCampo && fim) fimCampo.value = fim;
    }

    function mesesDoPeriodo() {
        const inicio = porId("dataInicio").value;
        const fim = porId("dataFim").value;
        const competencias = estado.competencias.length
            ? estado.competencias
            : Core.gerarCompetencias(inicio, fim);
        const primeiro = competencias[0]?.competencia || (inicio || "").slice(0, 7);
        const ultimo = competencias.at(-1)?.competencia || (fim || "").slice(0, 7);
        const seguinte = competencias[1]?.competencia || Core.proximaCompetencia(primeiro);
        return { primeiro, ultimo, seguinte, competencias };
    }

    function preencherDatasComPeriodo() {
        const { primeiro, ultimo, seguinte, competencias } = mesesDoPeriodo();
        if (!primeiro || !ultimo) return;

        document.querySelectorAll(".due-card[data-verba]").forEach((card) => {
            const prefixo = card.dataset.verba;
            const inicioCampo = porId(`${prefixo}-inicio`);
            const fimCampo = porId(`${prefixo}-fim`);
            if (!inicioCampo || !fimCampo) return;
            const atin = prefixo === "devida-atin";
            inicioCampo.value = atin ? seguinte : primeiro;
            fimCampo.value = ultimo;
        });

        const ti = estado.casoPadrao === "turma-2026-ti";
        const gt = estado.casoPadrao === "turma-2026-gt";
        if (!ti && !gt) return;

        const mapa = {};
        competencias.forEach((item, indice) => {
            mapa[item.competencia] = indice === 0
                ? ["vb"]
                : (gt ? ["vb", "pp", "pl", "atin"] : ["vb", "atin"]);
        });
        estado.rubricasRecebidasPorCompetencia = mapa;
        marcarVerbaDevida("pp", primeiro, ultimo, ti);
        marcarVerbaDevida("pl", primeiro, ti ? ultimo : primeiro, ti);
        marcarVerbaDevida("atin", seguinte, ultimo, false);
        organizarVerbas();
    }

    function casoSelecionado() {
        return document.querySelector("input[name='casoPadrao']:checked")?.value || "";
    }

    function formatarDataBr(valor) {
        if (!valor) return "—";
        const [ano, mes, dia] = valor.split("-");
        return `${dia}/${mes}/${ano}`;
    }

    function atualizarAjudaRubricas() {
        const ajuda = porId("ajudaRubricas");
        if (!ajuda) return;
        ajuda.textContent = estado.casoPadrao && estado.casoPadrao !== "personalizado"
            ? "Nos atalhos da turma 2026, o primeiro mês recebeu só o vencimento básico e os seguintes, básico e ATIN. Alterar estes itens aplica a mesma seleção a todos os meses."
            : "Desmarque somente o que não aparecia normalmente na folha.";
    }

    function atualizarPainelCaso() {
        const valor = casoSelecionado();
        const painel = porId("painelCaso");
        const resumo = porId("resumoCaso");
        const lista = porId("listaResumoCaso");
        const detalhe = porId("detalhePeriodo");
        const rotuloPeriodo = porId("resumoPeriodo");
        painel.classList.toggle("d-none", !valor);
        if (!valor) {
            atualizarAcoes();
            return;
        }
        const personalizado = valor === "personalizado";
        resumo.classList.toggle("d-none", personalizado);
        if (!personalizado) {
            const ti = valor === "turma-2026-ti";
            lista.innerHTML = ti
                ? `<li>AFR I, função Assistente Fiscal, ingresso em 14/08/2026.</li>
                   <li>Período com pagamento errado: 14/08/2026 a 31/10/2026.</li>
                   <li>A folha pagou só vencimento básico e ATIN (o ATIN a partir de setembro).</li>
                   <li>Faltam prêmio de produtividade e pró-labore em agosto, setembro e outubro.</li>`
                : `<li>AFR I em fiscalização direta, sem função, ingresso em 14/08/2026.</li>
                   <li>Agosto recebeu só o vencimento básico proporcional.</li>
                   <li>A produtividade de agosto é paga em setembro, e essa folha sai correta.</li>
                   <li>ATIN líquido extra teto entra a partir de setembro.</li>`;
        }
        rotuloPeriodo.textContent = personalizado
            ? "Informe o período"
            : `Período: ${formatarDataBr(porId("dataInicio").value)} a ${formatarDataBr(porId("dataFim").value)} — alterar`;
        detalhe.open = personalizado;
        atualizarAcoes();
    }

    function organizarVerbas() {
        const destinoAtivas = porId("verbasDevidas");
        const destinoOutras = porId("verbasSecundarias");
        const grupo = porId("grupoOutrasVerbas");
        if (!destinoAtivas || !destinoOutras || !grupo) return;
        const cards = [...document.querySelectorAll("#verbasDevidas .due-card, #verbasSecundarias .due-card")];
        if (estado.casoPadrao === "personalizado" || !estado.casoPadrao) {
            cards.forEach((card) => destinoAtivas.appendChild(card));
            grupo.classList.add("d-none");
            return;
        }
        let outras = 0;
        cards.forEach((card) => {
            if (card.querySelector(".verba-ativa")?.checked) {
                destinoAtivas.appendChild(card);
            } else {
                destinoOutras.appendChild(card);
                outras += 1;
            }
        });
        grupo.classList.toggle("d-none", outras === 0);
    }

    function aplicarCasoPadrao(valor) {
        estado.casoPadrao = valor;
        estado.overrides = {};
        estado.rubricasRecebidasPorCompetencia = {};
        estado.resultado = null;
        estado.conferenciaRenderizada = false;
        if (!valor) {
            atualizarPainelCaso();
            return;
        }
        if (valor === "personalizado") {
            try { atualizarCompetencias(); } catch (_) { /* o aviso aparece ao avançar */ }
            renderVerbas();
            preencherDatasComPeriodo();
            marcarRubricasRecebidas(RECEBIDAS_INICIAIS);
            porId("resumoRubricasCaso").classList.add("d-none");
            atualizarAjudaRubricas();
            atualizarPainelCaso();
            return;
        }

        const ti = valor === "turma-2026-ti";
        porId("dataInicio").value = "2026-08-14";
        porId("dataFim").value = ti ? "2026-10-31" : "2026-09-30";
        porId("cargoRetro").value = "1";
        porId("regimeRetro").value = "teto-rgps";
        filtrarFuncoesPorCargo();
        porId("funcaoRetro").value = ti ? "57" : "39";

        atualizarCompetencias();
        renderVerbas();
        preencherDatasComPeriodo();
        marcarRubricasRecebidas(RECEBIDAS_INICIAIS);

        porId("resumoRubricasCaso").textContent = ti
            ? "Atalho da TI: Assistente Fiscal. De agosto a outubro a folha pagou só VB e ATIN. Devidos: PP e pró-labore em ago/set/out. ATIN só a partir de setembro."
            : "Atalho do GT, sem função. Agosto recebeu só VB. A produtividade de agosto entra na folha de setembro, que está correta.";
        porId("resumoRubricasCaso").classList.remove("d-none");
        atualizarAjudaRubricas();
        atualizarPainelCaso();
    }

    function cardVerba(verba, personalizadaDinamica) {
        const prefixo = personalizadaDinamica ? `custom-${verba.id}` : `devida-${verba.id}`;
        const periodoInicio = estado.competencias[0]?.competencia || porId("dataInicio").value.slice(0, 7);
        const periodoFim = estado.competencias.at(-1)?.competencia || porId("dataFim").value.slice(0, 7);
        const inicioAtin = Core.proximaCompetencia(porId("dataInicio").value.slice(0, 7));
        const inicioVerba = verba.id === "atin" ? inicioAtin : periodoInicio;
        const camposValor = verba.personalizada ? `
            <div class="col-md-3">
                <label class="form-label small" for="${prefixo}-nome">Nome da verba</label>
                <input class="form-control" id="${prefixo}-nome" type="text" value="${escapar(verba.nome)}">
            </div>
            <div class="col-md-2">
                <label class="form-label small" for="${prefixo}-valor">Valor mensal cheio</label>
                <input class="form-control" id="${prefixo}-valor" type="number" min="0" step="0.01" value="${verba.valor || ""}">
            </div>
        ` : `<div class="col-md-5"><strong>${escapar(verba.nome)}</strong><div class="form-text">${verba.id === "atin" ? "Líquido, extra teto e devido só no mês seguinte ao ingresso. 300 UFESPs do mês, sem IR nem previdência." : verba.id === "adicionalTransporte" ? "Só na fiscalização direta. Parcela indenizatória: o sindicato ajuizou ação no passado e ela não entra no teto, na previdência nem no IRRF." : verba.id === "pp" ? "No GT sem função, a produtividade do mês é paga na competência seguinte." : "Valor calculado em cotas."}</div></div>`;

        return `
            <div class="due-card" data-verba="${prefixo}">
                <div class="row g-2 align-items-end">
                    <div class="col-md-1">
                        <div class="form-check">
                            <input class="form-check-input verba-ativa" id="${prefixo}-ativa" type="checkbox">
                            <label class="form-check-label" for="${prefixo}-ativa">Incluir</label>
                        </div>
                    </div>
                    ${camposValor}
                    <div class="col-md-2">
                        <label class="form-label small" for="${prefixo}-inicio">Desde</label>
                        <input class="form-control" id="${prefixo}-inicio" type="month" value="${inicioVerba}">
                    </div>
                    <div class="col-md-2">
                        <label class="form-label small" for="${prefixo}-fim">Até</label>
                        <input class="form-control" id="${prefixo}-fim" type="month" value="${periodoFim}">
                    </div>
                    ${verba.personalizada ? `
                    <div class="col-md-2">
                        <div class="form-check mb-2">
                            <input class="form-check-input" id="${prefixo}-teto" type="checkbox" checked>
                            <label class="form-check-label small" for="${prefixo}-teto">Sujeita ao teto e descontos</label>
                        </div>
                        ${personalizadaDinamica ? `<button class="btn btn-sm btn-outline-danger remover-personalizada" data-id="${verba.id}" type="button">Remover</button>` : ""}
                    </div>` : ""}
                </div>
            </div>`;
    }

    function renderVerbas() {
        const padrao = VERBAS_PADRAO.map((verba) => cardVerba(verba, false)).join("");
        const extras = estado.personalizadas.map((verba) => cardVerba(verba, true)).join("");
        porId("verbasDevidas").innerHTML = padrao + extras;
        const secundarias = porId("verbasSecundarias");
        if (secundarias) secundarias.innerHTML = "";
        organizarVerbas();
    }

    function lerVerbasDevidas() {
        const verbas = VERBAS_PADRAO.map((verba) => {
            const prefixo = `devida-${verba.id}`;
            return {
                id: prefixo,
                tipo: verba.personalizada ? "personalizada" : verba.id,
                nome: verba.personalizada ? porId(`${prefixo}-nome`).value.trim() : verba.nome,
                valor: verba.personalizada ? Number(porId(`${prefixo}-valor`).value) : undefined,
                inicio: porId(`${prefixo}-inicio`).value,
                fim: porId(`${prefixo}-fim`).value,
                sujeitaTeto: verba.personalizada ? porId(`${prefixo}-teto`).checked : verba.sujeitaTeto !== false,
                tributavel: verba.personalizada ? porId(`${prefixo}-teto`).checked : verba.tributavel !== false,
                liquida: verba.liquida === true,
                proporcional: verba.proporcional !== false,
                ativa: porId(`${prefixo}-ativa`).checked
            };
        });
        estado.personalizadas.forEach((verba) => {
            const prefixo = `custom-${verba.id}`;
            verbas.push({
                id: prefixo,
                tipo: "personalizada",
                nome: porId(`${prefixo}-nome`).value.trim(),
                valor: Number(porId(`${prefixo}-valor`).value),
                inicio: porId(`${prefixo}-inicio`).value,
                fim: porId(`${prefixo}-fim`).value,
                sujeitaTeto: porId(`${prefixo}-teto`).checked,
                tributavel: porId(`${prefixo}-teto`).checked,
                ativa: porId(`${prefixo}-ativa`).checked
            });
        });
        return verbas;
    }

    function atualizarCompetencias() {
        estado.competencias = Core.gerarCompetencias(porId("dataInicio").value, porId("dataFim").value);
        if (!estado.competencias.length) throw new Error("A data final deve ser igual ou posterior à data inicial.");
        const semTeto = estado.competencias.find((item) => !Data.tetoNaCompetencia(item.competencia));
        if (semTeto) throw new Error(`Ainda não há teto cadastrado para ${semTeto.competencia}. Escolha um período a partir de 2019.`);
        const semDescontos = estado.competencias.find((item) =>
            !Descontos.PREVIDENCIA.some((tabela) =>
                item.competencia >= tabela.inicio && item.competencia <= tabela.fim
            )
        );
        if (semDescontos) {
            throw new Error(`Ainda não há tabelas de descontos para ${semDescontos.competencia}. Escolha um período a partir de 2021.`);
        }
        const parciais = estado.competencias.filter((item) => item.eParcial);
        porId("resumoParcial").textContent = parciais.length
            ? `Mês parcial identificado: ${parciais.map((item) => `${item.competencia} (${item.diasTrabalhados} dias)`).join(", ")}.`
            : "Todos os meses do período têm 30 dias para o cálculo.";
    }

    function valorRubricaRecebida(rubrica, dias) {
        if (!rubrica) return 0;
        return rubrica.proporcional === false
            ? rubrica.valorCentavos
            : Core.proporcionalizar(rubrica.valorCentavos, dias);
    }

    function diasDaCompetencia(competencia) {
        const item = estado.competencias.find((base) => base.competencia === competencia);
        return estado.overrides[competencia]?.diasTrabalhados ?? item?.diasTrabalhados ?? 0;
    }

    function remuneracaoSujeitaTetoRecebida(competencia, dias) {
        const valores = valoresPerfil(competencia);
        return rubricasRecebidasSelecionadas(competencia).reduce((total, id) => {
            if (id === "pp" && valores.pp?.pagamentoMesSeguinte) {
                const anterior = Core.competenciaAnterior(competencia);
                const rubrica = valoresPerfil(anterior).pp;
                return total + valorRubricaRecebida(rubrica, diasDaCompetencia(anterior));
            }
            const rubrica = valores[id];
            if (!rubrica || rubrica.sujeitaTeto === false) return total;
            return total + valorRubricaRecebida(rubrica, dias);
        }, 0);
    }

    function indenizatoriaRecebida(competencia, id) {
        const valores = valoresPerfil(competencia);
        if (!rubricasRecebidasSelecionadas(competencia).includes(id)) return 0;
        return valores[id]?.valorCentavos || 0;
    }

    function textoIndenizatorias(competencia) {
        const itens = [
            ["ATIN", indenizatoriaRecebida(competencia, "atin")],
            ["Adicional de transporte", indenizatoriaRecebida(competencia, "adicionalTransporte")]
        ].filter(([, valor]) => valor > 0);
        if (!itens.length) return "—";
        return itens.map(([nome, valor]) => `${moeda(valor)}<div class="text-muted">${nome}, líquido extra teto</div>`).join("");
    }

    function salvarConferencia() {
        estado.competencias.forEach((item) => {
            const dias = Number(porId(`dias-${item.competencia}`).value);
            const teto = Number(porId(`teto-${item.competencia}`).value);
            const bruto = Number(porId(`bruto-${item.competencia}`).value);
            if (!Number.isInteger(dias) || dias < 1 || dias > 30) {
                throw new Error(`Informe de 1 a 30 dias em ${item.competencia}.`);
            }
            if (!(teto > 0) || bruto < 0) throw new Error(`Confira os valores monetários de ${item.competencia}.`);
            estado.overrides[item.competencia] = {
                diasTrabalhados: dias,
                tetoCentavos: Core.paraCentavos(teto),
                brutoRecebidoCentavos: Core.paraCentavos(bruto)
            };
        });
    }

    function renderConferencia() {
        porId("corpoConferencia").innerHTML = estado.competencias.map((item) => {
            const tetoInfo = Data.tetoNaCompetencia(item.competencia);
            const override = estado.overrides[item.competencia];
            const dias = override?.diasTrabalhados ?? item.diasTrabalhados;
            const bruto = override?.brutoRecebidoCentavos ?? remuneracaoSujeitaTetoRecebida(item.competencia, dias);
            const teto = override?.tetoCentavos ?? Core.paraCentavos(tetoInfo.valor);
            const indenizatorias = textoIndenizatorias(item.competencia);
            return `
                <tr>
                    <td><strong>${item.competencia.slice(5)}/${item.competencia.slice(0, 4)}</strong>${dias < 30 ? `<br><small class="text-muted">Parcial</small>` : ""}</td>
                    <td><input class="form-control form-control-sm" id="dias-${item.competencia}" aria-label="Dias trabalhados em ${item.competencia}" type="number" min="1" max="30" value="${dias}"></td>
                    <td><input class="form-control form-control-sm text-end" id="bruto-${item.competencia}" aria-label="Remuneração sujeita a teto em ${item.competencia}" type="number" min="0" step="0.01" value="${numero(bruto)}"></td>
                    <td class="text-end small">${indenizatorias}</td>
                    <td><input class="form-control form-control-sm text-end" id="teto-${item.competencia}" aria-label="Teto vigente em ${item.competencia}" type="number" min="0.01" step="0.01" value="${numero(teto)}"></td>
                    <td><a href="${tetoInfo.fonte}" target="_blank" rel="noopener" title="${escapar(tetoInfo.norma)}">Ver norma</a></td>
                </tr>`;
        }).join("");
    }

    function configuracaoCalculo() {
        return {
            competencias: estado.competencias,
            overrides: estado.overrides,
            rubricasRecebidas: rubricasRecebidasSelecionadas(),
            rubricasRecebidasPorCompetencia: estado.rubricasRecebidasPorCompetencia,
            dataIngresso: porId("dataInicio").value,
            verbasDevidas: lerVerbasDevidas(),
            obterTetoCentavos(competencia) {
                return Core.paraCentavos(Data.tetoNaCompetencia(competencia)?.valor);
            },
            obterValoresPerfil: valoresPerfil,
            calcularServicos: Judiciais.calcularServicos,
            servicos: {
                reflexoPR: { ativo: porId("servicoPR").checked },
                quinquenio: {
                    ativo: porId("servicoQuinquenio").checked,
                    incluirPrincipal: porId("incluirQuinquenioPrincipal").checked
                }
            }
        };
    }

    function validarVerbas() {
        for (const verba of lerVerbasDevidas().filter((item) => item.ativa)) {
            if (!verba.inicio || !verba.fim || verba.inicio > verba.fim) {
                throw new Error(`Confira o período da verba “${verba.nome || "sem nome"}”.`);
            }
            if (verba.tipo === "personalizada" && (!verba.nome || !(verba.valor > 0))) {
                throw new Error("Toda verba personalizada incluída precisa de nome e valor maior que zero.");
            }
        }
    }

    function opcoesDescontos() {
        return {
            regime: porId("regimeRetro").value,
            dependentesIR: Number(porId("dependentesIRRetro").value) || 0,
            complementarAtiva: porId("complementarAtiva").checked,
            percentualComplementar: Number(porId("percentualComplementar").value) || 0,
            iamspeAtivo: porId("iamspeAtivo").checked,
            percentualIamspe: Number(porId("percentualIamspe").value) || 0
        };
    }

    const ORDEM_FOLHA = ["vb", "pp", "pl", "quinquenio", "sextaParte", "pr", "atin", "adicionalTransporte", "override-bruto"];

    function ordenarFolha(itens) {
        return [...itens].sort((a, b) => {
            const posicao = (item) => {
                const indice = ORDEM_FOLHA.indexOf(item.id);
                return indice === -1 ? ORDEM_FOLHA.length : indice;
            };
            return posicao(a) - posicao(b);
        });
    }

    function linhaFolha(sinal, nome, valorCentavos, classe, detalhe) {
        return `<div class="item-resultado${classe ? ` ${classe}` : ""}">
            <div class="item-esquerda">
                <span>(${sinal}) ${escapar(nome)}</span>
                ${detalhe ? `<span class="item-cotas">${detalhe}</span>` : ""}
            </div>
            <span class="item-valor">${moeda(valorCentavos)}</span>
        </div>`;
    }

    function painelFolha({ titulo, itens, brutoCentavos, abateCentavos, tetoCentavos, extrasCentavos, finalCentavos, rotuloFinal }) {
        const visiveis = ordenarFolha(itens).filter((item) => item.valorCentavos);
        const daConta = visiveis.filter((item) => item.liquida !== true);
        const liquidas = visiveis.filter((item) => item.liquida === true);
        const temAbate = abateCentavos > 0;
        const temExtras = extrasCentavos > 0 || liquidas.length > 0;
        const aposTeto = brutoCentavos - abateCentavos;
        const parcelas = daConta.map((item) => linhaFolha("+", item.nome, item.valorCentavos)).join("")
            || `<div class="text-muted small py-2">Nenhuma rubrica neste mês.</div>`;
        const indenizatorias = liquidas.map((item) => linhaFolha("+", item.nome, item.valorCentavos, "text-success")).join("")
            || (extrasCentavos ? linhaFolha("+", "Extras líquidas e extra teto", extrasCentavos, "text-success") : "");
        return `<h3>${escapar(titulo)}</h3>
            <div class="subsecao">Cálculo da remuneração</div>
            ${parcelas}
            ${temAbate || temExtras ? linhaFolha("=", "Valor bruto", brutoCentavos, "fw-bold") : ""}
            ${temAbate ? linhaFolha("−", "Abate teto", abateCentavos, "text-danger", `(teto ${moeda(tetoCentavos)})`) : ""}
            ${temExtras && temAbate ? linhaFolha("=", "Após o teto", aposTeto, "fw-bold") : ""}
            ${temExtras ? `<div class="subsecao">Verbas indenizatórias</div>${indenizatorias}` : ""}
            ${linhaFolha("=", rotuloFinal, finalCentavos, "folha-final")}`;
    }

    function classeResultado(centavos) {
        if (centavos > 0) return "text-success";
        if (centavos < 0) return "text-danger";
        return "";
    }

    function linhaDesconto(nome, original, recalculado, diferenca, opcoes = {}) {
        if (!opcoes.sempre && !original && !recalculado && !diferenca) return "";
        const sinal = opcoes.sinal || "−";
        const classe = opcoes.classe || "text-danger";
        const diferencaClasse = opcoes.classeDiferenca !== undefined
            ? opcoes.classeDiferenca
            : (diferenca ? "text-danger" : "");
        return `
            <div class="discount-line ${classe}">
                <span>(${sinal}) ${nome}</span>
                <span>${moeda(original)}</span>
                <span>${moeda(recalculado)}</span>
                <strong class="${diferencaClasse}">${moeda(diferenca)}</strong>
            </div>`;
    }

    function renderResultado() {
        estado.resultado = Core.calcularRetroativos(configuracaoCalculo());
        const opcoes = opcoesDescontos();
        estado.resultado.linhas = estado.resultado.linhas.map((linha) => {
            const descontos = Descontos.diferencaDescontos(
                linha.competencia,
                linha.baseTributavelOriginalCentavos,
                linha.baseTributavelRecalculadaCentavos,
                opcoes
            );
            const descontosAdicionaisCentavos = descontos.diferenca.totalCentavos;
            return {
                ...linha,
                descontos,
                descontosAdicionaisCentavos,
                liquidoRetroativoCentavos: linha.retroativoAjustadoCentavos - descontosAdicionaisCentavos
            };
        });
        const { linhas, totais } = estado.resultado;
        totais.descontosCentavos = Core.somarCentavos(linhas.map((linha) => linha.descontosAdicionaisCentavos));
        totais.liquidoCentavos = Core.somarCentavos(linhas.map((linha) => linha.liquidoRetroativoCentavos));
        porId("totalBruto").textContent = moeda(totais.brutoCentavos);
        porId("totalExtrasLiquidos").textContent = moeda(totais.liquidasExtraCentavos);
        porId("totalAbate").textContent = moeda(totais.abateCentavos);
        porId("totalDescontos").textContent = moeda(totais.descontosCentavos);
        porId("totalLiquido").textContent = moeda(totais.liquidoCentavos);
        porId("totalReflexos").textContent = moeda(totais.reflexosCentavos);
        const banner = porId("bannerCaso");
        const rotulo = ROTULOS_CASO[estado.casoPadrao] || "Recálculo";
        banner.classList.remove("d-none");
        banner.innerHTML = `
            <div>
                <strong>${escapar(rotulo)}</strong>
                <span>${formatarDataBr(porId("dataInicio").value)} a ${formatarDataBr(porId("dataFim").value)}</span>
            </div>
            <div class="case-banner-actions no-print">
                <button class="btn btn-sm btn-outline-primary" id="bannerTrocarCaso" type="button">Trocar caso</button>
                <button class="btn btn-sm btn-outline-secondary" id="bannerAjustar" type="button">Ajustar dados</button>
            </div>`;
        porId("bannerTrocarCaso").addEventListener("click", () => mostrarPasso(1));
        porId("bannerAjustar").addEventListener("click", () => {
            try {
                prepararPerfil();
                mostrarPasso(2);
            } catch (erro) {
                mostrarErro(erro.message || "Confira as informações antes de continuar.");
            }
        });
        porId("corpoResultado").innerHTML = linhas.map((linha) => {
            const descontos = linha.descontos;
            const retroativos = [...linha.verbasDevidas, ...linha.reflexosJudiciais];
            return `<tr class="competencia-row">
                <td class="text-nowrap fw-semibold">${linha.competencia.slice(5)}/${linha.competencia.slice(0, 4)}${linha.eParcial ? `<br><small>${linha.diasTrabalhados} dias</small>` : ""}</td>
                <td class="text-end">${moeda(linha.remuneracaoBrutaOriginalCentavos)}</td>
                <td class="text-end">${moeda(linha.retroativoBrutoCentavos)}</td>
                <td class="text-end text-primary">${moeda(linha.retroLiquidoExtraCentavos)}</td>
                <td class="text-end">${moeda(linha.remuneracaoBrutaRecalculadaCentavos)}</td>
                <td class="text-end text-danger">${moeda(linha.abateIncrementalCentavos)}</td>
                <td class="text-end text-danger">${moeda(linha.descontosAdicionaisCentavos)}</td>
                <td class="text-end fw-bold ${classeResultado(linha.liquidoRetroativoCentavos)}">${moeda(linha.liquidoRetroativoCentavos)}</td>
            </tr>
            <tr class="detail-row">
                <td colspan="8">
                    <details>
                        <summary>Ver rubricas e descontos de ${linha.competencia.slice(5)}/${linha.competencia.slice(0, 4)}</summary>
                        <div class="detail-grid">
                            <section>
                                ${painelFolha({
                                    titulo: "Remuneração já paga",
                                    itens: linha.rubricasRecebidas,
                                    brutoCentavos: linha.remuneracaoBrutaOriginalCentavos,
                                    abateCentavos: linha.abateOriginalCentavos,
                                    tetoCentavos: linha.tetoCentavos,
                                    extrasCentavos: linha.liquidasRecebidasCentavos,
                                    finalCentavos: linha.remuneracaoAposTetoOriginalCentavos,
                                    rotuloFinal: "Recebido"
                                })}
                            </section>
                            <section>
                                ${painelFolha({
                                    titulo: "Verbas retroativas",
                                    itens: retroativos,
                                    brutoCentavos: linha.retroativoBrutoCentavos,
                                    abateCentavos: linha.abateIncrementalCentavos,
                                    tetoCentavos: linha.tetoCentavos,
                                    extrasCentavos: linha.retroLiquidoExtraCentavos,
                                    finalCentavos: linha.retroativoAjustadoCentavos,
                                    rotuloFinal: "A receber"
                                })}
                            </section>
                        </div>
                        <div class="discount-detail">
                            <div class="subsecao">Deduções</div>
                            <div class="discount-line discount-header">
                                <span>Desconto</span><span>Original</span><span>Recalculado</span><span>Diferença</span>
                            </div>
                            ${linhaDesconto("Previdência oficial", descontos.original.previdenciaCentavos, descontos.recalculado.previdenciaCentavos, descontos.diferenca.previdenciaCentavos)}
                            ${linhaDesconto("Previdência complementar", descontos.original.complementarCentavos, descontos.recalculado.complementarCentavos, descontos.diferenca.complementarCentavos)}
                            ${linhaDesconto("IRRF", descontos.original.irrfCentavos, descontos.recalculado.irrfCentavos, descontos.diferenca.irrfCentavos)}
                            ${linhaDesconto("IAMSPE", descontos.original.iamspeCentavos, descontos.recalculado.iamspeCentavos, descontos.diferenca.iamspeCentavos)}
                            ${linhaDesconto("Total das deduções", descontos.original.totalCentavos, descontos.recalculado.totalCentavos, descontos.diferenca.totalCentavos, { sempre: true, sinal: "=", classe: "fw-bold", classeDiferenca: descontos.diferenca.totalCentavos ? "text-danger" : "" })}
                            ${linhaDesconto("Líquido", linha.remuneracaoAposTetoOriginalCentavos - descontos.original.totalCentavos, linha.remuneracaoAposTetoRecalculadaCentavos - descontos.recalculado.totalCentavos, linha.liquidoRetroativoCentavos, { sempre: true, sinal: "=", classe: "folha-final", classeDiferenca: classeResultado(linha.liquidoRetroativoCentavos) })}
                        </div>
                    </details>
                </td>
            </tr>`;
        }).join("");
    }

    function validarCaso() {
        if (!casoSelecionado()) throw new Error("Escolha um caso para continuar.");
        atualizarCompetencias();
    }

    function validarPerfil() {
        if (!rubricasRecebidasSelecionadas().length) {
            throw new Error("Selecione ao menos uma rubrica recebida para calcular a ocupação do teto.");
        }
        const opcoes = opcoesDescontos();
        if (opcoes.complementarAtiva && !(opcoes.percentualComplementar > 0)) {
            throw new Error("Informe o percentual da previdência complementar.");
        }
        if (opcoes.iamspeAtivo && !(opcoes.percentualIamspe > 0)) {
            throw new Error("Informe o percentual total do IAMSPE.");
        }
        validarVerbas();
    }

    function salvarConferenciaSeVisivel() {
        if (!estado.conferenciaRenderizada || !porId("corpoConferencia")?.children.length) return;
        salvarConferencia();
    }

    function prepararPerfil() {
        validarCaso();
        renderConferencia();
        estado.conferenciaRenderizada = true;
        estado.visitouPerfil = true;
    }

    function prepararResultado() {
        validarCaso();
        validarPerfil();
        salvarConferenciaSeVisivel();
        renderResultado();
    }

    function atualizarProgresso() {
        document.querySelectorAll("#wizardProgress li").forEach((item, indice) => {
            const numero = indice + 1;
            item.classList.toggle("active",
                numero === estado.passo
                || numero === 1
                || (numero === 2 && estado.visitouPerfil)
                || (numero === 3 && Boolean(estado.resultado))
            );
            item.classList.toggle("current", numero === estado.passo);
            const acessivel = numero === 1 || (numero === 2 && Boolean(casoSelecionado())) || (numero === 3 && Boolean(estado.resultado));
            item.classList.toggle("reachable", acessivel);
            item.tabIndex = acessivel ? 0 : -1;
            item.setAttribute("role", "button");
        });
    }

    function mostrarPasso(novoPasso) {
        estado.passo = Math.min(3, Math.max(1, novoPasso));
        document.querySelectorAll(".wizard-step").forEach((secao) => {
            secao.classList.toggle("d-none", Number(secao.dataset.step) !== estado.passo);
        });
        atualizarAcoes();
        const fontes = document.querySelector(".sources");
        if (fontes) fontes.classList.toggle("d-none", estado.passo !== 3);
        const titulo = document.querySelector(`.wizard-step[data-step="${estado.passo}"] h1`);
        if (titulo) titulo.setAttribute("tabindex", "-1");
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (titulo) titulo.focus({ preventScroll: true });
    }

    function atualizarAcoes() {
        const valor = casoSelecionado();
        const avancar = porId("avancar");
        const voltar = porId("voltar");
        const revisar = porId("revisarDados");
        const atalho = valor && valor !== "personalizado";
        voltar.classList.toggle("d-none", estado.passo === 1);
        revisar.classList.toggle("d-none", !(estado.passo === 1 && atalho));
        avancar.classList.toggle("d-none", estado.passo === 3);
        voltar.textContent = estado.passo === 3 && estado.origemResultado !== 2 && !estado.visitouPerfil
            ? "Trocar caso"
            : "Voltar";
        atualizarProgresso();
        if (estado.passo === 3) return;
        if (!valor) {
            avancar.disabled = true;
            avancar.textContent = "Escolha um caso";
            return;
        }
        avancar.disabled = false;
        if (estado.passo === 1) avancar.textContent = atalho ? "Calcular resultado" : "Continuar";
        else avancar.textContent = "Calcular resultado";
    }

    function avancar() {
        limparErro();
        try {
            if (estado.passo === 1) {
                const valor = casoSelecionado();
                if (!valor) throw new Error("Escolha um caso para continuar.");
                if (valor === "personalizado") {
                    prepararPerfil();
                    mostrarPasso(2);
                    return;
                }
                estado.origemResultado = 1;
                prepararResultado();
                mostrarPasso(3);
                return;
            }
            if (estado.passo === 2) {
                estado.origemResultado = 2;
                prepararResultado();
                mostrarPasso(3);
            }
        } catch (erro) {
            mostrarErro(erro.message || "Confira as informações antes de continuar.");
        }
    }

    function revisarDados() {
        limparErro();
        try {
            prepararPerfil();
            mostrarPasso(2);
        } catch (erro) {
            mostrarErro(erro.message || "Confira as informações antes de continuar.");
        }
    }

    function voltar() {
        limparErro();
        if (estado.passo === 2) {
            try { salvarConferenciaSeVisivel(); } catch (_) { /* preserva campos válidos ao voltar */ }
            mostrarPasso(1);
            return;
        }
        if (estado.passo === 3) {
            mostrarPasso(estado.origemResultado === 2 || estado.visitouPerfil ? 2 : 1);
        }
    }

    function irParaPasso(destino) {
        limparErro();
        try {
            if (destino === estado.passo) return;
            if (destino === 1) {
                if (estado.passo === 2) {
                    try { salvarConferenciaSeVisivel(); } catch (_) { /* preserva campos válidos */ }
                }
                mostrarPasso(1);
                return;
            }
            if (destino === 2) {
                prepararPerfil();
                mostrarPasso(2);
                return;
            }
            if (destino === 3) {
                estado.origemResultado = estado.passo;
                prepararResultado();
                mostrarPasso(3);
            }
        } catch (erro) {
            mostrarErro(erro.message || "Confira as informações antes de continuar.");
        }
    }

    function csvCelula(valor) {
        return `"${String(valor ?? "").replaceAll('"', '""')}"`;
    }

    function exportarCsv() {
        if (!estado.resultado) return;
        const cabecalho = [
            "Competência", "Dias", "Rubricas recebidas", "Salário original", "Verbas devidas",
            "Retroativo bruto", "Extras líquidas", "Salário recalculado", "Abate teto", "Previdência adicional",
            "Complementar adicional", "IRRF adicional", "IAMSPE adicional", "Novos descontos",
            "Líquido retroativo", "Reflexos judiciais"
        ];
        const linhas = estado.resultado.linhas.map((linha) => [
            linha.competencia,
            linha.diasTrabalhados,
            linha.rubricasRecebidas.map((item) => `${item.nome}: ${numero(item.valorCentavos)}`).join(" | "),
            numero(linha.remuneracaoBrutaOriginalCentavos).replace(".", ","),
            linha.verbasDevidas.map((item) => `${item.nome}: ${numero(item.valorCentavos)}`).join(" | "),
            numero(linha.retroativoBrutoCentavos).replace(".", ","),
            numero(linha.retroLiquidoExtraCentavos).replace(".", ","),
            numero(linha.remuneracaoBrutaRecalculadaCentavos).replace(".", ","),
            numero(linha.abateIncrementalCentavos).replace(".", ","),
            numero(linha.descontos.diferenca.previdenciaCentavos).replace(".", ","),
            numero(linha.descontos.diferenca.complementarCentavos).replace(".", ","),
            numero(linha.descontos.diferenca.irrfCentavos).replace(".", ","),
            numero(linha.descontos.diferenca.iamspeCentavos).replace(".", ","),
            numero(linha.descontosAdicionaisCentavos).replace(".", ","),
            numero(linha.liquidoRetroativoCentavos).replace(".", ","),
            linha.reflexosJudiciais.map((item) => `${item.nome}: ${numero(item.valorCentavos).replace(".", ",")}`).join(" | ")
        ].map(csvCelula).join(";"));
        const blob = new Blob(["\uFEFF", [cabecalho.map(csvCelula).join(";"), ...linhas].join("\n")], { type: "text/csv;charset=utf-8" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "calculo-verbas-retroativas.csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 0);
    }

    function renderFontes() {
        porId("listaFontes").innerHTML = Data.TETOS_SP.map((item) => `
            <li>${item.inicio} a ${item.fim}: ${moeda(Core.paraCentavos(item.valor))} —
                <a href="${item.fonte}" target="_blank" rel="noopener">${escapar(item.norma)}</a>
            </li>`).join("") + `
            <li>ATIN / Nos Conformes: 300 UFESPs conforme o valor anual —
                <a href="${Data.FONTE_UFESP}" target="_blank" rel="noopener">SEFAZ/SP — valores da UFESP</a>
            </li>`;
        porId("listaFontesDescontos").innerHTML = `
            <li><a href="${Descontos.FONTE_INSS}" target="_blank" rel="noopener">INSS — tabelas históricas de contribuição</a></li>
            <li><a href="${Descontos.FONTE_RPPS}" target="_blank" rel="noopener">SEFAZ/SP — contribuição previdenciária dos servidores ativos</a></li>
            <li><a href="${Descontos.FONTE_IR}" target="_blank" rel="noopener">Receita Federal — tabelas históricas do IRPF</a></li>`;
    }

    function iniciar() {
        renderFuncoes();
        renderRubricasRecebidas();
        renderVerbas();
        renderFontes();
        atualizarPainelCaso();
        mostrarPasso(1);
        porId("avancar").addEventListener("click", avancar);
        porId("voltar").addEventListener("click", voltar);
        porId("revisarDados").addEventListener("click", revisarDados);
        document.querySelectorAll("input[name='casoPadrao']").forEach((opcao) => {
            opcao.addEventListener("change", (evento) => aplicarCasoPadrao(evento.target.value));
        });
        ["dataInicio", "dataFim"].forEach((id) => {
            porId(id).addEventListener("change", () => {
                estado.overrides = {};
                estado.conferenciaRenderizada = false;
                estado.resultado = null;
                try {
                    atualizarCompetencias();
                } catch (_) { /* o aviso aparece ao avançar */ }
                preencherDatasComPeriodo();
                atualizarPainelCaso();
            });
        });
        porId("rubricasRecebidas").addEventListener("change", () => {
            estado.rubricasRecebidasPorCompetencia = {};
            estado.conferenciaRenderizada = false;
        });
        porId("cargoRetro").addEventListener("change", filtrarFuncoesPorCargo);
        porId("exportarCsv").addEventListener("click", exportarCsv);
        porId("imprimirRelatorio").addEventListener("click", () => window.print());
        porId("complementarAtiva").addEventListener("change", (evento) => {
            porId("percentualComplementar").disabled = !evento.target.checked;
        });
        porId("iamspeAtivo").addEventListener("change", (evento) => {
            porId("percentualIamspe").disabled = !evento.target.checked;
        });
        porId("wizardProgress").addEventListener("click", (evento) => {
            const item = evento.target.closest("[data-goto]");
            if (!item || !item.classList.contains("reachable")) return;
            irParaPasso(Number(item.dataset.goto));
        });
        porId("wizardProgress").addEventListener("keydown", (evento) => {
            if (evento.key !== "Enter" && evento.key !== " ") return;
            const item = evento.target.closest("[data-goto]");
            if (!item || !item.classList.contains("reachable")) return;
            evento.preventDefault();
            irParaPasso(Number(item.dataset.goto));
        });
        porId("adicionarPersonalizada").addEventListener("click", () => {
            const verba = {
                id: estado.proximoId++,
                nome: "Outra verba",
                valor: "",
                personalizada: true
            };
            estado.personalizadas.push(verba);
            porId("verbasDevidas").insertAdjacentHTML("beforeend", cardVerba(verba, true));
        });
        const aoClicarVerba = (evento) => {
            const botao = evento.target.closest(".remover-personalizada");
            if (!botao) return;
            estado.personalizadas = estado.personalizadas.filter((item) => item.id !== Number(botao.dataset.id));
            botao.closest(".due-card").remove();
        };
        porId("verbasDevidas").addEventListener("click", aoClicarVerba);
        porId("verbasSecundarias").addEventListener("click", aoClicarVerba);
        porId("verbasDevidas").addEventListener("change", (evento) => {
            if (evento.target.classList.contains("verba-ativa")) organizarVerbas();
        });
        porId("verbasSecundarias").addEventListener("change", (evento) => {
            if (evento.target.classList.contains("verba-ativa")) organizarVerbas();
        });
        let detalhesAbertos = [];
        window.addEventListener("beforeprint", () => {
            detalhesAbertos = Array.from(document.querySelectorAll(".detail-row details")).map((item) => item.open);
            document.querySelectorAll(".detail-row details").forEach((item) => { item.open = true; });
        });
        window.addEventListener("afterprint", () => {
            document.querySelectorAll(".detail-row details").forEach((item, indice) => {
                item.open = detalhesAbertos[indice] || false;
            });
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        try {
            iniciar();
        } catch (erro) {
            const alerta = document.getElementById("mensagemErro");
            if (alerta) {
                alerta.textContent = erro.message || "Não foi possível iniciar a calculadora.";
                alerta.classList.remove("d-none");
            }
        }
    });
})();
