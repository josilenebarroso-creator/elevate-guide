# Elevate Guide — protótipo MCP

Assistente de apoio a educadores para compreender oportunidades Microsoft, reconhecer competências, organizar evidências e estruturar um portfólio profissional.

## O que existe nesta primeira versão

- Servidor MCP em TypeScript (transporte local `stdio`, para prototipagem).
- Ferramentas para diagnóstico, mapeamento de competências, organização de evidências e estruturação de portfólio.
- Sete Agent Skills no formato `SKILL.md`.
- Instruções centrais do agente e referências oficiais iniciais.

> Esta é uma base de desenvolvimento, não um agente publicado. O servidor ainda não foi executado neste ambiente nem conectado a um cliente MCP. A próxima etapa técnica será validar a instalação e migrar a entrada para Streamable HTTP remoto, com proteção de acesso, antes de publicar.

## Requisitos

- Node.js 20 ou superior
- npm
- Um cliente compatível com MCP para conectar ao servidor local

## Instalação

```bash
npm install
npm run build
npm start
```

O comando inicia o servidor por `stdio`. Não abra o processo num terminal separado se o cliente MCP for responsável por iniciá-lo.

## Configuração de cliente MCP

Exemplo genérico de configuração local (ajuste o caminho absoluto ao local em que descompactou o projeto):

```json
{
  "mcpServers": {
    "elevate-guide": {
      "command": "node",
      "args": ["/CAMINHO/ABSOLUTO/elevate-guide-mcp/dist/server.js"]
    }
  }
}
```

O formato exato pode variar conforme o cliente.

## Ferramentas MCP incluídas

- `diagnosticar_educador`: transforma respostas do educador num retrato inicial, sem atribuir elegibilidade.
- `mapear_competencias`: relaciona experiências descritas com competências demonstráveis.
- `organizar_evidencias`: propõe uma ficha de evidência e aponta lacunas de comprovação.
- `estruturar_portfolio`: organiza um projeto em contexto, objetivo, metodologia, recursos, contribuição e resultados verificáveis.
- `orientar_proximo_passo`: recomenda uma próxima ação de desenvolvimento baseada no estágio informado.

## Microsoft Learn MCP

Endpoint oficial: https://learn.microsoft.com/api/mcp

O Microsoft Learn MCP é público e não exige autenticação nem pagamento. Ele disponibiliza pesquisa e recuperação de documentação Microsoft. Ele não contém perfil individual, histórico profissional nem critérios privados do Microsoft Elevate.

A integração de cliente MCP com o Learn será implementada na etapa seguinte. O servidor Learn é dinâmico: o cliente deve descobrir as ferramentas disponíveis com `tools/list`, em vez de assumir nomes e esquemas permanentemente.

## Princípios de confiabilidade

1. Não inventar critérios, datas, benefícios, credenciais, resultados ou experiências.
2. Distinguir regras oficiais de recomendações do Elevate Guide.
3. Não afirmar que alguém é elegível ou será selecionado sem critérios oficiais atuais e evidências suficientes.
4. Pedir uma informação por vez quando faltar contexto essencial.
5. Tratar relatos do educador como declarações ainda não verificadas; pedir evidências quando necessário.
6. Proteger dados pessoais: não solicitar documentos de identificação, senhas ou informações sensíveis desnecessárias.

## Próximas etapas

1. Instalar dependências e compilar.
2. Testar as ferramentas no MCP Inspector.
3. Implementar cliente MCP para Microsoft Learn e descoberta dinâmica das ferramentas.
4. Adicionar fontes oficiais específicas do Microsoft Elevate.
5. Migrar para Streamable HTTP e publicar num serviço de hospedagem.
6. Criar interface de conversa para educadores.

## Referências

- MCP TypeScript SDK: https://github.com/modelcontextprotocol/typescript-sdk
- Microsoft Learn MCP: https://learn.microsoft.com/pt-br/training/support/mcp
- Referência do desenvolvedor Learn MCP: https://learn.microsoft.com/pt-br/training/support/mcp-developer-reference
- Agent Skills: https://agentskills.io/
