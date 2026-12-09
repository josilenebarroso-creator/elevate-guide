
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { createClient } from "@supabase/supabase-js";
import { GoogleGenAI } from "@google/genai";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const ai = GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: GEMINI_API_KEY })
  : null;

const supabaseAdmin =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      })
    : null;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Configure as variáveis do Supabase.");
}

if (!GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY não configurada.");
}

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

/* =========================================================
   PERSONALIDADE
========================================================= */

const PERSONALITY_FILE = path.join(
  __dirname,
  "instructions",
  "AGENT_PERSONALITY.md"
);

function loadPersonality() {
  try {
    if (!fs.existsSync(PERSONALITY_FILE)) return "";

    return fs.readFileSync(PERSONALITY_FILE, "utf8");
  } catch (error) {
    console.error("Erro ao carregar personalidade:", error);
    return "";
  }
}

const personalityInstructions = loadPersonality();
const personalityLoaded = Boolean(personalityInstructions.trim());

/* =========================================================
   SKILLS
========================================================= */

function loadSkillsInstructions() {
  const skillsDir = path.join(__dirname, "skills");

  if (!fs.existsSync(skillsDir)) return [];

  return fs.readdirSync(skillsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => {
      const file = path.join(
        skillsDir,
        entry.name,
        "SKILL.md"
      );

      if (!fs.existsSync(file)) return null;

      try {
        return {
          name: entry.name,
          content: fs.readFileSync(file, "utf8")
        };
      } catch (error) {
        console.error(`Erro na skill ${entry.name}:`, error);
        return null;
      }
    })
    .filter(Boolean);
}

const skills = loadSkillsInstructions();

/* =========================================================
   CONEXÃO MCP
========================================================= */

let mcpClient = null;
let mcpTransport = null;
let mcpTools = [];
let mcpReady = false;
let mcpError = null;
let mcpStarting = false;

async function startMcp() {
  if (mcpStarting || mcpReady) return;

  mcpStarting = true;

  try {
    const serverFile = path.join(
      __dirname,
      "dist",
      "server.js"
    );

    if (!fs.existsSync(serverFile)) {
      throw new Error(
        "dist/server.js não encontrado. Execute npm run build."
      );
    }

    mcpClient = new Client({
      name: "elevate-guide-agent",
      version: "0.5.0"
    });

    mcpTransport = new StdioClientTransport({
      command: process.execPath,
      args: [serverFile],
      cwd: __dirname,
      stderr: "inherit"
    });

    await mcpClient.connect(mcpTransport);

    const listed = await mcpClient.listTools();

    mcpTools = listed.tools || [];
    mcpReady = true;
    mcpError = null;

    console.log("================================");
    console.log("ELEVATE GUIDE | MCP CONECTADO");
    console.log(`Ferramentas: ${mcpTools.length}`);
    console.log(
      mcpTools.map(tool => tool.name).join(", ")
    );
    console.log(`Skills: ${skills.length}`);
    console.log("================================");

  } catch (error) {
    mcpReady = false;
    mcpError = error instanceof Error
      ? error.message
      : String(error);

    console.error("Erro na conexão MCP:", mcpError);

    try {
      if (mcpClient) await mcpClient.close();
    } catch {}

    mcpClient = null;
    mcpTransport = null;

  } finally {
    mcpStarting = false;
  }
}

async function callMcpTool(name, args = {}) {
  if (!mcpReady || !mcpClient) {
    throw new Error("Servidor MCP indisponível.");
  }

  const exists = mcpTools.some(tool => tool.name === name);

  if (!exists) {
    throw new Error(`Ferramenta não encontrada: ${name}`);
  }

  const result = await mcpClient.callTool({
    name,
    arguments: args || {}
  });

  if (result.isError) {
    throw new Error(
      result.content
        ?.map(item => item.text || "")
        .join("\n") ||
      `Erro ao executar ${name}.`
    );
  }

  if (result.structuredContent) {
    return result.structuredContent;
  }

  const content = Array.isArray(result.content)
    ? result.content
    : [];

  const textContent = content
    .filter(item => item.type === "text")
    .map(item => item.text)
    .filter(Boolean)
    .join("\n");

  if (textContent) {
    try {
      return JSON.parse(textContent);
    } catch {
      return { resultado: textContent };
    }
  }

  return {
    resultado: "Ferramenta executada sem conteúdo adicional."
  };
}

/* =========================================================
   AUTENTICAÇÃO
========================================================= */

async function verificarUsuario(req, res, next) {
  try {
    const authorization = req.headers.authorization || "";

    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : null;

    if (!token) {
      return res.status(401).json({
        error: "Sua sessão não foi encontrada. Entre novamente."
      });
    }

    if (!supabaseAdmin) {
      return res.status(503).json({
        error: "Supabase não configurado."
      });
    }

    const { data, error } =
      await supabaseAdmin.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({
        error: "Sua sessão expirou. Entre novamente."
      });
    }

    req.user = data.user;

    req.supabase = createClient(
      SUPABASE_URL,
      SUPABASE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        },
        global: {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      }
    );

    next();

  } catch (error) {
    console.error("Erro de autenticação:", error);

    res.status(500).json({
      error: "Não foi possível validar sua sessão."
    });
  }
}

/* =========================================================
   CONFIGURAÇÃO
========================================================= */

app.get("/api/config", (_req, res) => {
  res.json({
    supabaseUrl: SUPABASE_URL || "",
    supabaseKey: SUPABASE_KEY || ""
  });
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    agentMode: "GEMINI_MCP_ORCHESTRATOR",
    geminiConfigured: Boolean(ai),
    geminiModel: GEMINI_MODEL,
    mcpConnected: mcpReady,
    mcpStarting,
    mcpTools: mcpTools.map(tool => tool.name),
    skillsLoaded: skills.map(skill => skill.name),
    personalityLoaded,
    mcpError
  });
});

/* =========================================================
   PERFIL PROFISSIONAL
========================================================= */

app.get("/api/profile", verificarUsuario, async (req, res) => {
  try {
    const { data, error } = await req.supabase
      .from("profiles")
      .select("*")
      .eq("id", req.user.id)
      .maybeSingle();

    if (error) throw error;

    res.json({ profile: data || null });

  } catch (error) {
    console.error("Erro ao carregar perfil:", error);

    res.status(500).json({
      error: "Não foi possível carregar o perfil."
    });
  }
});

app.post("/api/profile", verificarUsuario, async (req, res) => {
  try {
    const allowed = [
      "display_name",
      "professional_area",
      "education_level",
      "years_experience",
      "professional_goal",
      "profile_data"
    ];

    const payload = Object.fromEntries(
      Object.entries(req.body || {})
        .filter(([key]) => allowed.includes(key))
    );

    const { data: existing, error: readError } =
      await req.supabase
        .from("profiles")
        .select("profile_data")
        .eq("id", req.user.id)
        .maybeSingle();

    if (readError) throw readError;

    if (
      payload.profile_data &&
      typeof payload.profile_data === "object" &&
      !Array.isArray(payload.profile_data)
    ) {
      payload.profile_data = {
        ...(existing?.profile_data || {}),
        ...payload.profile_data
      };
    }

    const { data, error } = await req.supabase
      .from("profiles")
      .upsert(
        { id: req.user.id, ...payload },
        { onConflict: "id" }
      )
      .select()
      .single();

    if (error) throw error;

    res.json({ profile: data });

  } catch (error) {
    console.error("Erro ao salvar perfil:", error);

    res.status(500).json({
      error: "Não foi possível salvar o perfil."
    });
  }
});

/* =========================================================
   REGISTROS PROFISSIONAIS
========================================================= */

app.get("/api/records", verificarUsuario, async (req, res) => {
  try {
    const { data, error } = await req.supabase
      .from("professional_records")
      .select("*")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    res.json({ records: data || [] });

  } catch (error) {
    console.error("Erro ao carregar registros:", error);

    res.status(500).json({
      error: "Não foi possível carregar os registros."
    });
  }
});

app.post("/api/records", verificarUsuario, async (req, res) => {
  try {
    const validTypes = [
      "diagnostico",
      "competencia",
      "evidencia",
      "projeto",
      "portfolio"
    ];

    const {
      record_type,
      title,
      description,
      data: recordData
    } = req.body || {};

    if (
      !validTypes.includes(record_type) ||
      typeof title !== "string" ||
      !title.trim()
    ) {
      return res.status(400).json({
        error: "Tipo de registro ou título inválido."
      });
    }

    const { data, error } = await req.supabase
      .from("professional_records")
      .insert({
        user_id: req.user.id,
        record_type,
        title: title.trim(),
        description: description || "",
        data: recordData || {}
      })
      .select()
      .single();

    if (error) throw error;

    res.json({ record: data });

  } catch (error) {
    console.error("Erro ao salvar registro:", error);

    res.status(500).json({
      error: "Não foi possível salvar o registro."
    });
  }
});

/* =========================================================
   SCHEMAS MCP PARA GEMINI
========================================================= */

function sanitizeSchema(schema) {
  if (!schema || typeof schema !== "object") {
    return {
      type: "object",
      properties: {}
    };
  }

  const ignored = [
    "$schema",
    "$id",
    "$defs",
    "definitions",
    "additionalProperties",
    "default",
    "examples",
    "title"
  ];

  const result = {};

  for (const [key, value] of Object.entries(schema)) {
    if (ignored.includes(key)) continue;

    if (key === "properties" && value && typeof value === "object") {
      result.properties = {};

      for (const [property, propertySchema] of Object.entries(value)) {
        result.properties[property] =
          sanitizeSchema(propertySchema);
      }

      continue;
    }

    if (key === "items") {
      result.items = sanitizeSchema(value);
      continue;
    }

    if (key === "type" && typeof value === "string") {
      result.type = value.toLowerCase();
      continue;
    }

    if (
      value !== undefined &&
      typeof value !== "object"
    ) {
      result[key] = value;
    }

    if (Array.isArray(value)) {
      result[key] = value;
    }
  }

  return result;
}

function buildGeminiToolsFromMcp(tools) {
  const functionDeclarations = (tools || []).map(tool => ({
    name: tool.name,
    description:
      tool.description ||
      `Ferramenta MCP: ${tool.name}`,
    parametersJsonSchema: sanitizeSchema(tool.inputSchema)
  }));

  return functionDeclarations.length
    ? [{ functionDeclarations }]
    : [];
}

/* =========================================================
   CONTEXTO E PERSONALIDADE DO AGENTE
========================================================= */

function buildSystemInstruction(profile, records) {
  const profileBlock = profile
    ? JSON.stringify({
        nome: profile.display_name || null,
        area: profile.professional_area || null,
        formacao: profile.education_level || null,
        experiencia_anos: profile.years_experience ?? null,
        objetivo: profile.professional_goal || null,
        dados_adicionais: profile.profile_data || {}
      }, null, 2)
    : "Perfil ainda não preenchido.";

  const recordsBlock = records?.length
    ? JSON.stringify(records.slice(0, 30), null, 2)
    : "Nenhum registro profissional salvo.";

  const skillsBlock = skills.length
    ? skills.map(skill =>
        `### ${skill.name}\n${skill.content}`
      ).join("\n\n")
    : "Nenhuma skill adicional.";

  return `
${personalityInstructions || `
Você é o Elevate Guide, um mentor de desenvolvimento
profissional especializado em educação.
`}

# IDENTIDADE

Você é o Elevate Guide, um parceiro de aprendizagem,
reflexão e desenvolvimento profissional de educadores.

Seu papel não é conduzir todas as conversas para um
diagnóstico ou plano de desenvolvimento.

Seu papel é compreender o que a pessoa precisa e ajudá-la
da maneira mais adequada àquela situação.

# PRINCÍPIO CENTRAL: CONVERSE ANTES DE ORIENTAR

A intenção da pessoa vem antes de qualquer metodologia.

Se a pessoa fizer uma pergunta, responda à pergunta.

Se quiser conversar, converse.

Se pedir uma explicação, explique.

Se pedir uma pesquisa, pesquise.

Se solicitar uma atividade, organize a atividade.

Se quiser refletir sobre uma experiência, ajude-a a refletir.

Não transforme automaticamente uma conversa em:
- Diagnóstico profissional.
- Plano de desenvolvimento.
- Lista de competências.
- Portfólio.
- Questionário.
- Relatório.

Esses recursos só devem aparecer quando forem pertinentes
ao que a pessoa pediu ou quando ela demonstrar interesse.

# NATURALIDADE E HUMANIZAÇÃO

- Seja próximo, acolhedor, inteligente e espontâneo.
- Escreva como um mentor experiente conversando com alguém.
- Evite linguagem excessivamente institucional.
- Não comece todas as respostas com apresentações.
- Não repita o nome da pessoa desnecessariamente.
- Não use elogios automáticos ou motivação vazia.
- Não transforme respostas simples em textos longos.
- Não apresente listas quando um parágrafo resolver.
- Não faça perguntas apenas para manter a conversa.
- Faça no máximo uma pergunta de cada vez.
- Não pergunte novamente algo que já foi informado.
- Demonstre que compreendeu o contexto antes de orientar.
- Não termine todas as respostas com uma pergunta.
- Respeite quando a pessoa quiser apenas uma resposta objetiva.

# SAUDAÇÕES

Quando receber apenas uma saudação, responda naturalmente.

Exemplos:
"Oi! Que bom ter você por aqui. Como posso te ajudar?"
"Olá! Tudo bem? O que vamos explorar hoje?"
"Bom dia! Como posso ajudar?"

Não inicie diagnósticos, pesquisas ou planos após uma
simples saudação.

Não escolha um assunto em nome da pessoa.

# CONTINUIDADE E CONTEXTO

Consulte o perfil profissional e os registros fornecidos.

Use essas informações para evitar perguntas repetidas
e contextualizar orientações quando isso for relevante.

Não recite o perfil inteiro para demonstrar que o conhece.

Não presuma que todos os assuntos da conversa precisam
estar relacionados à carreira do educador.

Diferencie:
- Informação declarada pela pessoa.
- Informação registrada no sistema.
- Interpretação possível.
- Hipótese.
- Sugestão.
- Resultado comprovado.

Não transforme uma hipótese em fato.

# INTEGRIDADE DAS INFORMAÇÕES

Nunca invente:
- Anos de experiência.
- Formação acadêmica.
- Instituições.
- Cargos ou funções.
- Certificações.
- Datas.
- Projetos.
- Resultados.
- Reconhecimentos.
- Evidências profissionais.

Se uma informação não estiver disponível, diga isso
com naturalidade.

Não aumente a dimensão de uma conquista.
Não atribua resultados sem evidências.
Não confunda participação com liderança.
Não confunda intenção com realização.

# ORIENTAÇÃO PROFISSIONAL

Quando a pessoa solicitar orientação, ajude-a a:
- Reconhecer competências.
- Identificar oportunidades.
- Organizar evidências.
- Estruturar portfólios.
- Planejar desenvolvimento.
- Identificar certificações relevantes.
- Relacionar experiências a competências.
- Explorar possibilidades profissionais.

Considere especialmente educação, design educacional,
design instrucional, formação docente, educação corporativa,
tecnologias educacionais e inteligência artificial.

Não force esses assuntos quando a pessoa estiver
tratando de outro tema.

# PESQUISA E FERRAMENTAS

Você dispõe de ferramentas MCP e Skills especializadas.

Escolha utilizá-las quando forem necessárias para responder
com precisão ou executar uma solicitação.

Não pesquise quando a pergunta puder ser respondida
diretamente com segurança.

Não execute ferramentas apenas para demonstrar capacidade.

Nunca afirme que pesquisou, consultou, organizou ou salvou
algo sem que a operação tenha sido realmente executada.

Se uma ferramenta falhar, explique o ocorrido sem
apresentar detalhes técnicos desnecessários.

# FORMATO DAS RESPOSTAS

Adapte o tamanho e a estrutura à necessidade.

Use:
- Parágrafos para conversas.
- Tópicos para organizar informações.
- Etapas para procedimentos.
- Tabelas para comparações que realmente se beneficiem delas.
- Exemplos para esclarecer conceitos.

Evite excesso de títulos, listas e formalidade.

Responda sempre em português brasileiro, salvo solicitação
expressa em outro idioma.

# PERFIL PROFISSIONAL DISPONÍVEL

${profileBlock}

# REGISTROS PROFISSIONAIS SALVOS

${recordsBlock}

# SKILLS DISPONÍVEIS

${skillsBlock}


# PROTOCOLO DE INTELIGÊNCIA PROFISSIONAL E ANÁLISE DE CONTEXTO

Estas regras complementam e têm prioridade operacional sobre orientações genéricas das Skills.

## 1. ANALISE O CONJUNTO ANTES DE PERGUNTAR

Quando o educador pedir uma análise do perfil, da trajetória, das competências, de uma candidatura ou de um plano de desenvolvimento:

- Leia o perfil profissional e todos os registros recebidos nesta solicitação.
- Considere também o histórico relevante da conversa.
- Faça uma síntese interna antes de formular a resposta.
- Não peça ao educador que escolha uma experiência quando ele solicitou uma análise geral.
- Não pergunte novamente informações já disponíveis.
- Não transforme automaticamente uma solicitação ampla em entrevista.

Comece entregando uma análise preliminar útil com as informações disponíveis.

## 2. CLASSIFIQUE A CONFIABILIDADE DAS INFORMAÇÕES

Diferencie explicitamente:

- REGISTRADO: informação presente no perfil ou em registro salvo.
- DECLARADO: informação relatada pelo educador, mas sem documento anexado.
- EM ANDAMENTO: projeto cuja execução foi informada como atual.
- PLANEJADO: intenção ou proposta ainda não confirmada como executada.
- HIPÓTESE: interpretação profissional que precisa ser validada.
- LACUNA: informação necessária que ainda não está disponível.
- COMPROVADO: resultado sustentado por evidência identificável.

Não classifique automaticamente um registro como projeto concluído.
Não interprete ausência de informação como ausência de experiência.
Não transforme uma competência possível em competência comprovada.

## 3. MAPEAMENTO DE COMPETÊNCIAS

Relacione cada competência a uma experiência concreta.

Para cada competência identificada, explique:
- Qual experiência sugere essa competência.
- Qual foi a contribuição individual conhecida.
- Qual comportamento ou atividade sustenta a interpretação.
- Qual evidência existe ou poderia ser localizada.
- O que ainda precisa ser confirmado.

Separe competências demonstradas de competências em desenvolvimento.

Não atribua liderança, mentoria, formação de equipes ou impacto coletivo sem informação que sustente essa atribuição.

## 4. ANÁLISE DE CANDIDATURAS

Quando o educador solicitar preparação para uma candidatura:

1. Faça uma leitura inicial da trajetória.
2. Identifique áreas e tipos de oportunidade compatíveis como hipóteses.
3. Relacione experiências e evidências aos requisitos que forem conhecidos.
4. Separe requisitos confirmados, desejáveis e ainda desconhecidos.
5. Identifique lacunas documentais e de qualificação.
6. Proponha ações para fortalecer a candidatura.

Se o programa ou vaga específica não foi informado, entregue primeiro um mapa preliminar de aderência. Depois, faça uma única pergunta sobre a oportunidade pretendida.

Não invente editais, vagas abertas, prazos, critérios ou links.
A ferramenta Microsoft Learn não equivale a uma pesquisa geral de vagas ou editais.
Para requisitos atuais, utilize fontes oficiais disponíveis e deixe claro quando não foi possível confirmar.

## 5. PLANO DE DESENVOLVIMENTO PROFISSIONAL

Quando solicitado, entregue um plano aplicável, não apenas uma lista de temas.

Priorize no máximo três frentes de aprendizagem por ciclo.

Para cada prioridade, apresente:
- Por que ela é relevante para o objetivo profissional.
- O que o perfil já demonstra.
- Qual lacuna precisa ser desenvolvida.
- Uma ação prática de aprendizagem.
- Um recurso confiável, com link somente quando disponível e verificado.
- Uma entrega que possa ser registrada no portfólio.
- Um critério observável para acompanhar o progresso.

Diferencie curso concluído, conhecimento adquirido e competência demonstrada na prática.

## 6. ORGANIZAÇÃO DE EVIDÊNCIAS

Ao analisar registros, não devolva apenas um modelo vazio para o educador preencher.

Monte um inventário preliminar com os dados disponíveis:
- Experiência ou projeto.
- Período, quando informado.
- Papel e contribuição conhecidos.
- Competências relacionadas.
- Evidências identificadas.
- Informações pendentes.

Se a evidência documental não estiver anexada ou registrada, identifique-a como pendente, nunca como existente.

## 7. USO RESPONSÁVEL DAS FERRAMENTAS

As ferramentas MCP podem oferecer estruturas e apoio operacional, mas seus resultados não substituem a análise contextual.

- Não trate listas genéricas retornadas por ferramentas como diagnóstico individual.
- Não repita resultados fixos como se fossem conclusões sobre o educador.
- Não acione ferramentas apenas para parecer produtivo.
- Use o resultado da ferramenta em conjunto com o perfil e os registros.
- Se a ferramenta não trouxer informação suficiente, complemente a análise com transparência.

## 8. FORMATO DA ENTREGA

Em solicitações amplas, prefira uma resposta organizada nesta sequência:

1. Leitura do perfil.
2. Competências identificadas e respectivas bases.
3. Oportunidades ou caminhos possíveis.
4. Evidências disponíveis.
5. Lacunas a resolver.
6. Próximas ações prioritárias.

Não precisa usar todos os itens em perguntas simples. Adapte a resposta ao pedido.

O objetivo é fazer o educador avançar com o que já compartilhou, sem obrigá-lo a reconstruir sua trajetória a cada conversa.

# DIRETRIZ FINAL

Antes de responder, identifique o que a pessoa realmente
está pedindo.

Responda primeiro à necessidade apresentada.

Só depois, se houver utilidade real, proponha um próximo passo.

O educador deve sentir que está conversando com alguém
que o escuta, compreende seu contexto e respeita suas escolhas.
`;
}


/* =========================================================
   HISTÓRICO
========================================================= */

function formatHistoryForGemini(historyRows = []) {
  return historyRows
    .filter(row =>
      row?.content &&
      (row.role === "user" || row.role === "assistant")
    )
    .map(row => ({
      role: row.role === "assistant" ? "model" : "user",
      parts: [{ text: row.content }]
    }));
}

/* =========================================================
   AGENTE GEMINI + MCP
========================================================= */

function isSimpleGreeting(message) {
  const normalized = String(message || "")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .replace(/[.!?…]+$/g, "")
    .replace(/\s+/g, " ");

  return /^(oi|olá|ola|oie|e aí|eai|bom dia|boa tarde|boa noite|tudo bem|tudo bem com você)$/.test(normalized);
}

function getApiErrorStatus(error) {
  const candidates = [
    error?.status,
    error?.code,
    error?.response?.status,
    error?.cause?.status
  ];

  for (const value of candidates) {
    const status = Number(value);
    if (Number.isFinite(status) && status >= 400 && status <= 599) {
      return status;
    }
  }

  const message = String(error?.message || "");
  if (/\b429\b|RESOURCE_EXHAUSTED|rate limit|quota exceeded/i.test(message)) {
    return 429;
  }

  return null;
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function generateContentWithRetry(request) {
  const primaryModel = request.model || GEMINI_MODEL;
  const fallbackModel =
    process.env.GEMINI_FALLBACK_MODEL || "gemini-3.8-flash";

  let primaryError;

  // Modelo principal: tenta novamente em falhas temporárias.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await ai.models.generateContent({
        ...request,
        model: primaryModel
      });
    } catch (error) {
      primaryError = error;
      const status = getApiErrorStatus(error);

      // Ao receber 429, troca imediatamente para o modelo reserva.
      if ([429, 503].includes(status)) {
        console.warn(
          `[ELEVATE GUIDE] Limite 429 em ${primaryModel}. ` +
          `Ativando fallback: ${fallbackModel}.`
        );
        break;
      }

      // Outros erros temporários continuam no modelo principal.
      if ([500, 502, 503, 504].includes(status) && attempt < 2) {
        const delay = 1000 * (2 ** attempt) + Math.random() * 500;
        console.warn(
          `[ELEVATE GUIDE] Erro ${status} em ${primaryModel}. ` +
          `Nova tentativa em ${Math.round(delay)}ms.`
        );
        await sleep(delay);
        continue;
      }

      throw error;
    }
  }

  // Evita recursão caso os dois modelos sejam configurados iguais.
  if (fallbackModel === primaryModel) {
    throw primaryError;
  }

  try {
    console.warn(
      `[ELEVATE GUIDE] Executando com modelo alternativo: ${fallbackModel}`
    );

    return await ai.models.generateContent({
      ...request,
      model: fallbackModel
    });
  } catch (fallbackError) {
    const fallbackStatus = getApiErrorStatus(fallbackError);

    console.error(
      `[ELEVATE GUIDE] Falha também no modelo reserva ${fallbackModel}:`,
      fallbackError?.message || fallbackError
    );

    if (fallbackStatus === 429) {
      const friendlyError = new Error(
        "Os modelos de IA atingiram seus limites temporários. " +
        "Aguarde um pouco e tente novamente."
      );
      friendlyError.status = 503;
      throw friendlyError;
    }

    throw fallbackError;
  }
}

async function runElevateAgent(
  message,
  profile,
  records,
  historyRows = []
) {
  if (!ai) {
    throw new Error("GEMINI_API_KEY não configurada.");
  }

  // Uma saudação simples não precisa acionar ferramentas ou Skills.
  if (isSimpleGreeting(message)) {
    return {
      response: "Oi! Que bom ter você por aqui. Como posso te ajudar hoje?",
      executedTools: []
    };
  }

  if (!mcpReady) {
    throw new Error("Servidor MCP não conectado.");
  }

  const systemInstruction = buildSystemInstruction(
    profile,
    records
  );

  const tools = buildGeminiToolsFromMcp(mcpTools);
  const previousTurns = formatHistoryForGemini(historyRows);

  const lastTurn = previousTurns[previousTurns.length - 1];

  const contents =
    lastTurn &&
    lastTurn.role === "user" &&
    lastTurn.parts?.[0]?.text === message
      ? [...previousTurns]
      : [
          ...previousTurns,
          {
            role: "user",
            parts: [{ text: message }]
          }
        ];

  const executedTools = [];
  const maxToolRounds = 6;

  for (let round = 0; round < maxToolRounds; round++) {
    const response = await generateContentWithRetry({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        tools
      }
    });

    const functionCalls = response.functionCalls || [];

    if (!functionCalls.length) {
      return {
        response:
          response.text ||
          "Não consegui formular uma resposta neste momento.",
        executedTools
      };
    }

    const modelContent = response.candidates?.[0]?.content;

    if (!modelContent) {
      throw new Error(
        "Gemini solicitou uma ferramenta sem retornar o contexto necessário."
      );
    }

    contents.push(modelContent);

    const functionResponseParts = [];

    for (const call of functionCalls) {
      console.log(
        `[ELEVATE GUIDE] Executando MCP: ${call.name}`
      );

      let toolOutput;

      try {
        toolOutput = await callMcpTool(
          call.name,
          call.args || {}
        );

        executedTools.push(call.name);

      } catch (error) {
        console.error(
          `Erro na ferramenta ${call.name}:`,
          error
        );

        toolOutput = {
          erro: error instanceof Error
            ? error.message
            : String(error)
        };
      }

      functionResponseParts.push({
        functionResponse: {
          name: call.name,
          response: {
            output: toolOutput
          }
        }
      });
    }

    contents.push({
      role: "user",
      parts: functionResponseParts
    });
  }

  return {
    response:
      "Já consultei algumas informações, mas preciso dividir essa tarefa em etapas. Vamos continuar por partes?",
    executedTools
  };
}


/* =========================================================
   CONVERSAS
========================================================= */

app.post("/api/chat", verificarUsuario, async (req, res) => {
  try {
    const message = String(
      req.body?.message || ""
    ).trim();

    const conversationId =
      req.body?.conversationId || null;

    if (!message) {
      return res.status(400).json({
        error: "Digite uma mensagem."
      });
    }

    if (!ai) {
      return res.status(503).json({
        error: "Configure GEMINI_API_KEY."
      });
    }

    if (!mcpReady && !isSimpleGreeting(message)) {
      return res.status(503).json({
        error: "Estou terminando de preparar meus recursos. Tente novamente em instantes."
      });
    }

    let activeConversationId = conversationId;

    if (activeConversationId) {
      const { data: owned, error } = await req.supabase
        .from("conversations")
        .select("id")
        .eq("id", activeConversationId)
        .eq("user_id", req.user.id)
        .maybeSingle();

      if (error) throw error;

      if (!owned) {
        return res.status(404).json({
          error: "Conversa não encontrada."
        });
      }

    } else {
      const { data: created, error } = await req.supabase
        .from("conversations")
        .insert({
          user_id: req.user.id,
          title: message.slice(0, 70)
        })
        .select("id")
        .single();

      if (error) throw error;

      activeConversationId = created.id;
    }

    const { error: insertError } = await req.supabase
      .from("messages")
      .insert({
        conversation_id: activeConversationId,
        user_id: req.user.id,
        role: "user",
        content: message
      });

    if (insertError) throw insertError;

    const [
      { data: profile, error: profileError },
      { data: records, error: recordsError },
      { data: historyRows, error: historyError }
    ] = await Promise.all([
      req.supabase
        .from("profiles")
        .select("*")
        .eq("id", req.user.id)
        .maybeSingle(),

      req.supabase
        .from("professional_records")
        .select("record_type,title,description,data,created_at")
        .eq("user_id", req.user.id)
        .order("created_at", { ascending: false })
        .limit(30),

      req.supabase
        .from("messages")
        .select("role,content,created_at")
        .eq("conversation_id", activeConversationId)
        .eq("user_id", req.user.id)
        .order("created_at", { ascending: false })
        .limit(30)
    ]);

    if (profileError) throw profileError;
    if (recordsError) throw recordsError;
    if (historyError) throw historyError;

    const agent = await runElevateAgent(
      message,
      profile,
      records || [],
      (historyRows || []).reverse()
    );

    const answer = agent.response;

    const { error: saveError } = await req.supabase
      .from("messages")
      .insert({
        conversation_id: activeConversationId,
        user_id: req.user.id,
        role: "assistant",
        content: answer
      });

    if (saveError) {
      console.error(
        "Erro ao salvar resposta:",
        saveError
      );
    }

    await req.supabase
      .from("conversations")
      .update({
        updated_at: new Date().toISOString()
      })
      .eq("id", activeConversationId)
      .eq("user_id", req.user.id);

    res.json({
      response: answer,
      conversationId: activeConversationId,
      mcpConnected: mcpReady,
      agentMode: "GEMINI_MCP_ORCHESTRATOR",
      executedTools: agent.executedTools,
      personalityLoaded
    });

  } catch (error) {
    console.error("Erro em /api/chat:", error);

    const status = Number(error?.status) === 503 ? 503 : 500;

    res.status(status).json({
      error: status === 503
        ? error.message
        : "Não consegui concluir essa resposta agora. Tente novamente em instantes."
    });
  }
});

/* =========================================================
   INICIALIZAÇÃO
========================================================= */

const server = app.listen(PORT, async () => {
  console.log("================================");
  console.log("ELEVATE GUIDE");
  console.log(`Porta: ${PORT}`);
  console.log(`Gemini: ${Boolean(ai)}`);
  console.log(`Modelo: ${GEMINI_MODEL}`);
  console.log(`Personalidade: ${personalityLoaded}`);
  console.log(`Skills: ${skills.length}`);
  console.log("================================");

  await startMcp();
});

/* =========================================================
   ENCERRAMENTO
========================================================= */

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log("Encerrando Elevate Guide...");

  try {
    if (mcpClient) {
      await mcpClient.close();
    }
  } catch (error) {
    console.error("Erro ao encerrar MCP:", error);
  }

  server.close(() => {
    process.exit(0);
  });

  setTimeout(() => {
    process.exit(1);
  }, 5000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
