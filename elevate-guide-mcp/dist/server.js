import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
const server = new McpServer({ name: "elevate-guide", version: "0.2.0" });
const skillCatalog = [
    { id: "diagnostico-educador", title: "Diagnóstico do educador", description: "Identifica experiências, objetivos, conhecimentos e próximos passos." },
    { id: "orientacao-elevate", title: "Orientação Microsoft Elevate", description: "Ajuda a compreender caminhos, comunidades e oportunidades Microsoft para educadores." },
    { id: "mapeamento-competencias", title: "Mapeamento de competências", description: "Relaciona experiências reais a competências profissionais e digitais." },
    { id: "organizacao-evidencias", title: "Organização de evidências", description: "Transforma práticas reais em evidências documentadas, sem inventar resultados." },
    { id: "construcao-portfolio", title: "Construção de portfólio", description: "Organiza projetos, resultados, reflexões e evidências em um portfólio." },
    { id: "apoio-candidatura", title: "Apoio à candidatura", description: "Ajuda a preparar candidaturas com base nos critérios e nas experiências comprovadas." },
    { id: "desenvolvimento-profissional", title: "Desenvolvimento profissional", description: "Propõe trilhas de aprendizagem e planos de desenvolvimento." }
];
function textResult(value) {
    return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}
server.registerTool("listar_habilidades", {
    title: "Listar habilidades do Elevate Guide",
    description: "Lista as áreas de apoio e especialidades disponíveis no Elevate Guide.",
    inputSchema: {}
}, async () => textResult(skillCatalog));
server.registerTool("diagnosticar_educador", {
    title: "Diagnosticar trajetória do educador",
    description: "Organiza um diagnóstico inicial a partir das informações fornecidas pelo educador. Não presume dados ausentes.",
    inputSchema: {
        area: z.string().optional(),
        experiencia: z.string().optional(),
        formacao: z.string().optional(),
        ferramentas: z.array(z.string()).optional(),
        objetivos: z.string().optional()
    }
}, async ({ area, experiencia, formacao, ferramentas, objetivos }) => textResult({
    diagnostico: "Diagnóstico inicial baseado somente nos dados informados.",
    informacoes: { area: area ?? null, experiencia: experiencia ?? null, formacao: formacao ?? null, ferramentas: ferramentas ?? [], objetivos: objetivos ?? null },
    lacunas: ["Confirmar experiências e períodos", "Identificar evidências concretas", "Definir objetivo prioritário"],
    orientacao: "Use este diagnóstico como ponto de partida; valide cada informação com o educador."
}));
server.registerTool("mapear_competencias", {
    title: "Mapear competências profissionais",
    description: "Relaciona uma experiência real a competências demonstráveis e sugere evidências que podem comprová-las.",
    inputSchema: {
        experiencia: z.string(),
        contexto: z.string().optional(),
        ferramentas: z.array(z.string()).optional()
    }
}, async ({ experiencia, contexto, ferramentas }) => textResult({
    experiencia,
    contexto: contexto ?? null,
    ferramentas: ferramentas ?? [],
    competenciasCandidatasParaInvestigar: ["Planejamento educacional", "Mediação da aprendizagem", "Cultura digital", "Colaboração", "Avaliação e análise de resultados"],
    observacao: "Esta lista é apenas um conjunto de possibilidades para investigar. Não representa competências identificadas ou comprovadas nesta experiência. Cruze os dados com o perfil, os registros e as evidências antes de concluir.",
    evidenciasSugeridas: ["Plano ou sequência didática", "Material produzido", "Registro de aplicação", "Feedback recebido", "Dados de aprendizagem contextualizados"]
}));
server.registerTool("organizar_evidencias", {
    title: "Organizar evidências profissionais",
    description: "Cria uma estrutura para documentar uma prática ou projeto real, sem fabricar indicadores ou resultados.",
    inputSchema: {
        projeto: z.string(),
        objetivo: z.string().optional(),
        atividades: z.array(z.string()).optional(),
        resultadosInformados: z.string().optional(),
        evidenciasDisponiveis: z.array(z.string()).optional()
    }
}, async ({ projeto, objetivo, atividades, resultadosInformados, evidenciasDisponiveis }) => textResult({
    projeto,
    objetivo: objetivo ?? "A definir",
    atividades: atividades ?? [],
    resultados: resultadosInformados ?? "Ainda não informados; não presumir resultados.",
    evidenciasDisponiveis: evidenciasDisponiveis ?? [],
    estruturaRecomendada: ["Contexto e público", "Problema ou necessidade", "Objetivo", "Planejamento", "Execução", "Resultados comprovados", "Reflexão e próximos passos", "Links e anexos"],
    pendencias: ["Acrescentar datas e contexto", "Anexar evidências verificáveis", "Separar resultados observados de expectativas"]
}));
server.registerTool("estruturar_portfolio", {
    title: "Estruturar portfólio do educador",
    description: "Propõe uma estrutura de portfólio baseada em experiências e evidências fornecidas.",
    inputSchema: {
        nomeProfissional: z.string().optional(),
        objetivo: z.string().optional(),
        experiencias: z.array(z.string()).optional(),
        projetos: z.array(z.string()).optional(),
        certificacoes: z.array(z.string()).optional()
    }
}, async ({ nomeProfissional, objetivo, experiencias, projetos, certificacoes }) => textResult({
    nomeProfissional: nomeProfissional ?? "Não informado",
    objetivo: objetivo ?? "A definir",
    secoes: ["Apresentação profissional", "Formação", "Experiência", "Projetos e práticas", "Competências", "Certificações", "Evidências", "Desenvolvimento contínuo"],
    experiencias: experiencias ?? [], projetos: projetos ?? [], certificacoes: certificacoes ?? [],
    regra: "Não incluir certificações, cargos, resultados ou competências que não tenham sido confirmados."
}));
server.registerTool("orientar_proximo_passo", {
    title: "Orientar próximo passo profissional",
    description: "Sugere próximos passos de desenvolvimento a partir do objetivo, experiência e estágio atual informados.",
    inputSchema: {
        objetivo: z.string(),
        experienciaAtual: z.string().optional(),
        prazo: z.string().optional(),
        restricoes: z.string().optional()
    }
}, async ({ objetivo, experienciaAtual, prazo, restricoes }) => textResult({
    objetivo,
    experienciaAtual: experienciaAtual ?? "Não informado",
    prazo: prazo ?? "Não informado",
    restricoes: restricoes ?? "Não informadas",
    plano: [
        { etapa: "Diagnosticar", acao: "Mapear o ponto de partida e as lacunas." },
        { etapa: "Priorizar", acao: "Escolher uma competência ou oportunidade prioritária." },
        { etapa: "Aprender", acao: "Selecionar formação oficial ou prática orientada." },
        { etapa: "Aplicar", acao: "Desenvolver uma prática ou projeto real." },
        { etapa: "Comprovar", acao: "Registrar evidências e refletir sobre os resultados." }
    ]
}));
server.registerTool("buscar_conteudo_microsoft_learn", {
    title: "Buscar conteúdo público no Microsoft Learn",
    description: "Pesquisa conteúdos públicos indexados no Microsoft Learn. Retorna títulos, descrições e links oficiais quando encontrados. Não substitui a consulta às páginas oficiais específicas de programas, inscrições e critérios atualizados.",
    inputSchema: {
        consulta: z.string().min(2).describe("Tema ou pergunta de pesquisa, por exemplo Microsoft Elevate para Educadores, Copilot ou Minecraft Education."),
        idioma: z.enum(["pt-br", "en-us", "es-es"]).optional().describe("Idioma dos resultados; padrão pt-br."),
        limite: z.number().int().min(1).max(10).optional().describe("Quantidade máxima de resultados; padrão 6.")
    }
}, async ({ consulta, idioma, limite }) => {
    const locale = idioma ?? "pt-br";
    const top = limite ?? 6;
    const endpoint = new URL("https://learn.microsoft.com/api/search");
    endpoint.searchParams.set("search", consulta);
    endpoint.searchParams.set("locale", locale);
    endpoint.searchParams.set("$top", String(top));
    endpoint.searchParams.set("scoringprofile", "semantic-answers");
    endpoint.searchParams.set("facet", "category");
    endpoint.searchParams.set("facet", "products");
    endpoint.searchParams.set("facet", "tags");
    endpoint.searchParams.set("expandScope", "true");
    endpoint.searchParams.set("includeQuestion", "false");
    endpoint.searchParams.set("applyOperator", "false");
    endpoint.searchParams.set("partnerId", "LearnSite");
    try {
        const response = await fetch(endpoint, { headers: { "accept": "application/json", "user-agent": "ElevateGuide/0.2" }, signal: AbortSignal.timeout(12000) });
        if (!response.ok)
            throw new Error(`Microsoft Learn respondeu com HTTP ${response.status}`);
        const data = await response.json();
        const results = (Array.isArray(data.results) ? data.results : []).map((item) => ({
            titulo: item.title ?? "Sem título",
            descricao: item.description ?? "",
            url: item.url ?? ""
        })).filter((item) => {
            try {
                return ["learn.microsoft.com", "education.microsoft.com", "microsoft.com", "support.microsoft.com"].includes(new URL(item.url).hostname);
            }
            catch {
                return false;
            }
        }).slice(0, top);
        return textResult({ consulta, idioma: locale, fonte: "Microsoft Learn", resultados: results, aviso: "Busca pública de conteúdo do Microsoft Learn. Ela pode não indexar páginas de todos os programas Microsoft; confirme inscrições, elegibilidade, datas e benefícios na página oficial do programa." });
    }
    catch (error) {
        return textResult({ consulta, erro: error instanceof Error ? error.message : "Falha na busca", orientacao: "Não foi possível consultar o Microsoft Learn agora. Não apresente informações atuais como verificadas; tente novamente ou consulte a página oficial." });
    }
});
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
}
main().catch((error) => {
    console.error("Falha ao iniciar o servidor MCP:", error);
    process.exit(1);
});
