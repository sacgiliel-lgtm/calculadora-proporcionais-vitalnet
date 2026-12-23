# Calculadora de Proporcionais — Vital Net Telecom (Portal SAC)

![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite&logoColor=white)
![Uso](https://img.shields.io/badge/uso-interno-0f2851)

Aplicação web **interna** da **Vital Net Telecom** para a equipe de **Atendimento ao Cliente (SAC) e Cobrança**. Ela calcula valores proporcionais, mostra a memória de cálculo passo a passo, exibe o comparativo entre cenários e gera mensagens padronizadas prontas para envio ao cliente ou registro de protocolo no ERP (Voalle).

> **Aviso:** o sistema é de uso exclusivamente interno. Telas, regras e valores não devem ser divulgados a pessoas externas à empresa. Somente as mensagens voltadas ao cliente geradas no passo 03 se destinam ao assinante.

## Sumário

- [Visão geral](#visão-geral)
- [Premissas gerais de cálculo](#premissas-gerais-de-cálculo)
- [Módulos e regras de cálculo](#módulos-e-regras-de-cálculo)
  - [1. Reativação](#1-reativação)
  - [2. Troca de vencimento](#2-troca-de-vencimento)
  - [3. Mudança de plano (Upgrade e Downgrade)](#3-mudança-de-plano-upgrade-e-downgrade)
- [Validações e avisos](#validações-e-avisos)
- [Funcionalidades da interface](#funcionalidades-da-interface)
- [Tecnologias](#tecnologias)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Como executar localmente](#como-executar-localmente)
- [Scripts disponíveis](#scripts-disponíveis)
- [Build, CI e deploy](#build-ci-e-deploy)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Como alterar as regras de negócio](#como-alterar-as-regras-de-negócio)
- [Privacidade e armazenamento de dados](#privacidade-e-armazenamento-de-dados)
- [Limitações conhecidas](#limitações-conhecidas)
- [Boas práticas de atendimento](#boas-práticas-de-atendimento)
- [Créditos](#créditos)

## Visão geral

Em atendimentos de regularização financeira, mudança de vencimento ou troca de plano, o operador precisa calcular cobranças proporcionais com base em períodos exatos de uso. Fazer isso à mão gera erros de contagem de dias e de arredondamento, e cada atendente explica o valor de um jeito.

A calculadora resolve isso em três etapas, todas atualizadas em tempo real:

| Etapa | Painel | O que entrega |
|:-----:|--------|---------------|
| **01** | Parâmetros da simulação | Formulário com validação visual de campos obrigatórios, dicas contextuais e avisos de datas |
| **02** | Memória de cálculo | Valor diário, dias contados, subtotal bruto, arredondamento, valor total e comparativo *antes × depois* |
| **03** | Mensagem e registro do atendimento | Scripts prontos para **WhatsApp**, **Protocolo / ERP** e **Formal / E-mail**, com botões de cópia rápida |

## Premissas gerais de cálculo

- **Base mensal comercial de 30 dias.** O valor diário é `mensalidade / 30`, independentemente de o mês ter 28, 29, 30 ou 31 dias.
- **Precisão intermediária de 2 casas.** O valor diário, os subtotais e o total são arredondados a 2 casas decimais (`Number(valor.toFixed(2))`) antes de serem combinados. Por isso `R$ 80,00 / 30` vira `R$ 2,67`, e não `2,6666…`, e as multiplicações seguintes usam `2,67`.
- **Arredondamento comercial para múltiplo de R$ 5,00.** O proporcional final é arredondado para o múltiplo de R$ 5,00 mais próximo. Valores exatamente no meio (por exemplo `R$ 2,50`) sobem, porque a função é `Math.round`.

```text
round5(valor) = Math.round(valor / 5) * 5
```

- **Transparência interna vs. comunicação externa.** Na memória de cálculo e no resumo de **Protocolo / ERP**, tanto o valor bruto quanto o valor arredondado são exibidos. Nas mensagens destinadas ao cliente (**WhatsApp** e **Formal / E-mail**), o texto apresenta diretamente o valor final já arredondado, sem citar o valor bruto nem mencionar que houve arredondamento.
- **Datas sem fuso horário.** Datas são lidas como `AAAA-MM-DD` e fixadas ao meio-dia local. A diferença em dias não sofre efeito de horário de verão nem de fuso.
- **Dia a dia inteiro.** A diferença entre duas datas é sempre um número inteiro de dias.

## Módulos e regras de cálculo

### 1. Reativação

Regulariza e reativa conexões bloqueadas por inadimplência. Soma os dias em que a conexão continuou ativa depois do vencimento (até o bloqueio efetivo) aos dias entre a reativação e o próximo vencimento.

**Entradas**

| Campo | Símbolo | Obrigatório | Observação |
|-------|:-------:|:-----------:|------------|
| Valor da mensalidade | `M` | Sim | Aceita formato brasileiro (`80,00`, `1.250,50`) |
| Vencimento do boleto considerado | `D_venc` | Sim | Vencimento do primeiro boleto em atraso que ocasionou o bloqueio do contrato |
| Data efetiva do bloqueio | `D_bloq` | Sim | Quando o sistema bloqueou de fato, considerando finais de semana e feriados |
| Data da reativação | `D_reat` | Sim | Já vem preenchida com a data de hoje |
| Próximo vencimento | `D_prox` | Sim | |
| Dias adicionais manuais | `Dias_extra` | Não | Número inteiro ≥ 0, ideal para casos de desbloqueios ou ajustes extras de uso |

**Fórmulas**

```text
1. Valor diário
   V_dia = M / 30

2. Dias de uso após o vencimento (a partir do dia seguinte ao vencimento, até o bloqueio)
   Dias_base = max(0, D_bloq - D_venc)
   Dias_uso  = Dias_base + Dias_extra
   V_uso     = Dias_uso * V_dia

3. Dias futuros (contagem inclusiva: conta o dia da reativação e o do próximo vencimento)
   Dias_fut = min(30, max(0, (D_prox - D_reat) + 1))   (teto de 30 dias)
   V_fut    = Dias_fut * V_dia

4. Total a pagar
   V_bruto = V_uso + V_fut
   Total   = round5(V_bruto)
```

**Exemplo** — mensalidade `R$ 80,00`, vencimento `29/10/2026`, bloqueio `06/11/2026`, reativação `25/11/2026`, próximo vencimento `29/11/2026`:

```text
V_dia     = 80,00 / 30                = R$ 2,67
Dias_uso  = 06/11 - 29/10             = 8 dias   → 8 x 2,67 = R$ 21,36
Dias_fut  = (29/11 - 25/11) + 1       = 5 dias   → 5 x 2,67 = R$ 13,35
V_bruto   = 21,36 + 13,35             = R$ 34,71
Total     = round5(34,71)             = R$ 35,00
```

### 2. Troca de vencimento

Usado quando o assinante pede para mudar a data de vencimento e é preciso cobrir os dias entre o vencimento atual e o novo.

**Entradas:** mensalidade (`M`), vencimento atual (`D_atual`) e novo vencimento (`D_novo`), todos obrigatórios.

**Fórmulas**

```text
1. Valor diário
   V_dia = M / 30

2. Dias adicionais
   Dias_adic = max(0, D_novo - D_atual)

3. Proporcional
   V_bruto = Dias_adic * V_dia
   V_prop  = round5(V_bruto)

4. Próximo pagamento (a taxa de R$ 1,20 de geração de boleto é somada
   DEPOIS do arredondamento)
   Total = M + V_prop + 1,20
```

**Exemplo** — mensalidade `R$ 80,00`, de `25/11/2026` para `10/12/2026`:

```text
V_dia    = R$ 2,67
Dias     = 10/12 - 25/11   = 15 dias → 15 x 2,67 = R$ 40,05
V_prop   = round5(40,05)   = R$ 40,00
Total    = 80,00 + 40,00 + 1,20 = R$ 121,20
```

Depois do ajuste, o cliente volta a pagar só a mensalidade, no novo dia de vencimento.

> As mensagens ao cliente deste módulo **detalham a taxa de R$ 1,20** (mensalidade + proporcional + taxa) e pedem a confirmação do assinante antes da alteração.

### 3. Mudança de plano (Upgrade e Downgrade)

O módulo identifica automaticamente a operação pela comparação das mensalidades. Quando a nova mensalidade é maior, calcula um **upgrade**; quando é menor, calcula um **downgrade**. Valores iguais não geram cálculo válido. Em ambos os casos, a base é somente a diferença entre os planos, proporcional aos dias entre a data inicial considerada e o próximo vencimento.

**Entradas**

| Campo | Símbolo | Obrigatório | Observação |
|-------|:-------:|:-----------:|------------|
| Mensalidade atual | `M_atual` | Sim | Deve ser maior que zero |
| Nova mensalidade | `M_nova` | Sim | Deve ser maior que zero e diferente da atual |
| Data da troca do equipamento | `D_inicio` | Não | Se vazio, usa a data atual do sistema |
| Próximo vencimento | `D_venc` | Sim | Deve ser posterior à data inicial considerada |

**Fórmulas comuns**

```text
1. Diferença mensal e valor diário
   Diferenca = abs(M_nova - M_atual)
   V_dia     = Diferenca / 30

2. Dias restantes (D_inicio = data da troca do equipamento, ou hoje se vazio)
   Dias_rest = max(0, D_venc - D_inicio)

3. Proporcional
   V_bruto = Dias_rest * V_dia
   V_prop  = round5(V_bruto)
```

**Upgrade — nova mensalidade maior**

```text
Total da próxima cobrança = M_nova + V_prop
```

Exemplo: de `R$ 100,00` para `R$ 160,00`, com diferença de `R$ 60,00`, valor diário de `R$ 2,00` e 15 dias restantes:

```text
V_prop = round5(15 x 2,00) = R$ 30,00
Total  = 160,00 + 30,00   = R$ 190,00
```

**Downgrade — nova mensalidade menor**

```text
Valor estimado da próxima mensalidade = M_nova - V_prop
```

Exemplo: de `R$ 160,00` para `R$ 100,00`, com diferença de `R$ 60,00`, valor diário de `R$ 2,00` e 15 dias restantes:

```text
Desconto = round5(15 x 2,00) = R$ 30,00
Total    = 100,00 - 30,00   = R$ 70,00
```

O valor proporcional (acréscimo no upgrade ou desconto no downgrade) é aplicado **uma única vez** na próxima mensalidade. A partir do ciclo seguinte, a cobrança volta ao valor integral da nova mensalidade. Se o desconto calculado superar a nova mensalidade, a interface exibe um alerta para conferência do crédito; o sistema não define automaticamente como esse excedente deve ser tratado.

> No texto de upgrade ao cliente, a aplicação informa a renovação da vigência contratual por mais 12 meses, a possibilidade de multa rescisória antes do prazo e solicita documento com foto, assinatura e CPF do titular para gerar o link de assinatura. As mensagens de downgrade detalham o desconto proporcional e seu efeito na próxima mensalidade.

## Validações e avisos

A aplicação separa **erros** (bloqueiam a geração das mensagens e o salvamento) de **avisos** (apenas alertam).

| Situação | Tipo | Comportamento |
|----------|:----:|---------------|
| Campo obrigatório vazio | Erro | Campo em vermelho, badge `Campo vazio` e mensagem orientativa |
| Mensalidade ≤ 0 (Reativação e Troca de vencimento) | Erro | Cálculo marcado como inválido |
| Mudança de plano: mensalidade atual ou nova vazia/≤ 0 | Erro | Cálculo inválido |
| Reativação: total calculado de `R$ 0,00` (sem dias cobráveis, ou subtotal abaixo de R$ 2,50, que arredonda para zero) | Erro | Cálculo inválido, com o aviso específico **"Total zerado"** no painel de resultado |
| Troca de vencimento: novo vencimento não posterior ao atual | Erro | Cálculo inválido (0 dias adicionais) |
| Mudança de plano: mensalidade atual igual à nova | Erro | Cálculo inválido (não há diferença para calcular) |
| Mudança de plano: próximo vencimento sem dias restantes | Erro | Cálculo inválido (0 dias) |
| Reativação: bloqueio **antes** do vencimento | Aviso | Campo em amarelo, badge `Confira`; nenhum dia de uso pós-vencimento é contado |
| Reativação: reativação **depois** do próximo vencimento | Aviso | Campo em amarelo, badge `Confira`; nenhum dia futuro é contado |
| Reativação: próximo vencimento a **mais de 30 dias** da reativação | Aviso | Campo em amarelo; a contagem futura é limitada a 30 dias (a mensagem informa o teto) |

Enquanto houver erro, os botões **Salvar simulação no histórico**, **Copiar mensagem** e **Copiar p/ Protocolo** ficam desabilitados e a caixa de texto permanece vazia. Isso evita copiar um texto com `R$ 0,00` e datas `—`. Os avisos de data aparecem também como resumo no painel de resultado, e o cálculo segue disponível.

## Funcionalidades da interface

- **Três módulos de cálculo** na barra lateral: Reativação, Troca de vencimento e Mudança de plano (Upgrade ou Downgrade, detectados automaticamente).
- **Cálculo em tempo real:** memória de cálculo, comparativo e mensagens atualizam a cada digitação.
- **Dados de exemplo sinalizados:** os campos iniciam com valores demonstrativos marcados com a badge **`Exemplo`** e um banner no topo do formulário. A badge some do campo assim que ele é editado. Os valores monetários de exemplo são `R$ 80,00` (mensalidade), `R$ 100,00` (plano atual) e `R$ 160,00` (novo plano). As **datas de exemplo são relativas ao dia de hoje**, não fixas:

  | Campo | Data de exemplo |
  |-------|-----------------|
  | Vencimento do boleto considerado (Reativação) | hoje − 20 dias |
  | Data efetiva do bloqueio (Reativação) | hoje − 13 dias |
  | Data da reativação (Reativação) | hoje |
  | Próximo vencimento (Reativação) | um mês após o vencimento considerado (com ajuste para o último dia do mês, quando necessário) |
  | Vencimento atual (Troca de vencimento) | hoje |
  | Novo vencimento (Troca de vencimento) | hoje + 15 dias |
  | Próximo vencimento (Mudança de plano) | hoje + 15 dias |

  - **`Limpar campos`** zera o formulário do módulo ativo para um novo atendimento.
  - **`Restaurar exemplo`** devolve os valores demonstrativos.
  - A **Data da reativação** nunca é tratada como exemplo: vem com a data de hoje, inclusive depois de `Limpar campos`.
- **Dias adicionais manuais** (Reativação): campo opcional para somar dias de desbloqueio ou ajuste. A soma aparece discriminada na memória de cálculo, nas mensagens e no histórico (por exemplo `9 (8+1) + 5 dias`).
- **Comparativo antes × depois:** cartão posicionado logo abaixo do total a pagar (`total-card`), contrastando o **Cenário atual** com o **Cenário ajustado** e exibindo um *badge* com a diferença financeira entre eles. O badge só aparece com o cálculo válido e muda por módulo: na **Reativação** compara o total com a mensalidade (`Igual à mensalidade`, `+R$ x` ou `−R$ x vs. mensalidade`); na **Troca de vencimento** mostra o acréscimo no primeiro boleto (`+R$ x no 1º boleto`); na **Mudança de plano** mostra o acréscimo proporcional único no upgrade ou o desconto único no downgrade, além da diferença mensal entre os planos.
- **Múltiplos formatos de mensagem e registro (Passo 03):**
  - **WhatsApp:** texto direto e claro formatado para envio ao cliente, exibindo diretamente o valor final arredondado (sem citar valor bruto ou arredondamento).
  - **Protocolo / ERP:** resumo técnico em linha única otimizado para colar no relato do atendimento no Voalle, mantendo os valores bruto e arredondado. Pode ser copiado a qualquer momento pelo botão de atalho **`Copiar p/ Protocolo`**, mesmo enquanto outra aba estiver ativa.
  - **Formal / E-mail:** texto estruturado para comunicação formal ao assinante, também apresentando diretamente o valor final arredondado.
  - **Aviso interno no rodapé do painel:** lembra o atendente quando o texto exibe apenas o valor final arredondado (abas de cliente) ou ambos os valores (aba de protocolo).
- **Cópia que funciona também em HTTP:** a Clipboard API só opera em HTTPS ou `localhost`. Ao abrir o app pelo IP da rede (`http://IP:5173`) ou se a API falhar, a cópia usa automaticamente um método alternativo (`execCommand("copy")`). Só se ambos falharem aparece o aviso para copiar manualmente.
- **Virada do dia:** a data de "hoje" é reconferida ao voltar para a aba e a cada minuto. Quando o dia muda com o app aberto, a **Data da reativação** (se ainda for a data do dia anterior) e as **datas de exemplo não editadas** passam para o novo dia, e um aviso informa a troca. Na **Mudança de plano**, se a data da troca do equipamento estiver vazia, a data inicial considerada acompanha o novo dia. Datas que o operador alterou são preservadas; a única exceção é uma reativação digitada que coincida exatamente com a data do dia anterior, que é tratada como o valor padrão.
- **Histórico à prova de dados inválidos:** ao carregar, cada registro é validado; os incompletos ou adulterados são descartados em vez de travar a tela, e ids repetidos de versões antigas recebem um id novo. Os registros novos usam `crypto.randomUUID()` (com alternativa em HTTP).
- **Dicas contextuais (`?`)** em campos cuja regra não é óbvia, como o *Vencimento do boleto considerado*.
- **Modal "Como funciona o cálculo":** explica passo a passo a conta com os valores reais da simulação ativa. Fecha pelo `×`, por clique fora ou pela tecla `Esc`.
- **Histórico local persistente:** guarda até **60** simulações, as mais recentes primeiro. Cada registro guarda o tipo de cálculo, a data do salvamento, o total e um resumo numérico. Abre numa **gaveta lateral** (fecha com `×`, clique fora ou `Esc`) e permite limpar tudo, com confirmação do navegador. Não há exclusão individual nem reabertura de um registro no formulário.
- **Avisos (toasts)** que desaparecem sozinhos após 4,5 segundos e podem ser dispensados com um clique.
- **Acessibilidade básica:** `aria-label`s, `role="dialog"`, `role="tablist"`, foco movido para o botão de fechar ao abrir a gaveta, tooltips acessíveis por teclado e respeito a `prefers-reduced-motion`.
- **Design responsivo** para desktop e celular (breakpoints em 1100 px e 760 px).

## Tecnologias

- **React 18** e **TypeScript 5** (modo `strict`)
- **Vite 5** com `@vitejs/plugin-react`
- **CSS puro** com Custom Properties, na identidade visual da Vital Net Telecom (paleta extraída da logo; fontes *Plus Jakarta Sans* e *Inter*, via Google Fonts)
- **Web Storage API** (`localStorage` para histórico e aba de mensagem; `sessionStorage` para o aviso de acesso), **Clipboard API** (`navigator.clipboard`) e **Fetch API** (aviso de acesso opcional)
- Sem bibliotecas de UI, de datas ou de estado: nenhuma dependência além de `react` e `react-dom`

## Estrutura do projeto

```text
calculadora-proporcionais-vitalnet/
├── .github/
│   └── workflows/
│       └── build.yml          # CI: instala dependências e roda o build (Node 20)
├── images/                    # Raiz de arquivos estáticos (publicDir do Vite)
│   ├── favicon.svg            # Ícone do site
│   └── vitalnet-logo.png      # Logotipo oficial
├── public/
│   └── favicon.svg            # Cópia do favicon (não é usada: veja "Limitações conhecidas")
├── src/
│   ├── App.tsx                # Todo o app em um só arquivo (~1.500 linhas): cálculos, estados, validações, comparativo, modal, gaveta de histórico e mensagens por canal
│   ├── index.css              # Estilos globais, tema, responsividade e estados de validação (~2.260 linhas)
│   ├── main.tsx               # Ponto de entrada React
│   └── vite-env.d.ts          # Tipos do Vite e da variável VITE_ACCESS_NOTIFY_URL
├── index.html                 # Documento HTML raiz (pt-BR, meta tags, `noindex` e favicon)
├── package.json               # Dependências e scripts
├── render.yaml                # Blueprint de deploy no Render (site estático, rewrite e cabeçalho X-Robots-Tag)
├── tsconfig.json              # Configuração do TypeScript
├── vite.config.ts             # Configuração do Vite (publicDir: "images")
└── README.md                  # Este documento
```

## Como executar localmente

### Pré-requisitos

- **Node.js 18 ou superior** (a CI usa a versão 20)
- **npm**

### Passo a passo

```bash
# 1. Instale as dependências
npm install

# 2. Inicie o servidor de desenvolvimento
npm run dev
```

Acesse o endereço exibido no terminal (normalmente `http://localhost:5173`). O servidor escuta em `0.0.0.0`, então também pode ser aberto por outros dispositivos da mesma rede, como um celular, usando o IP da máquina. Nesse acesso por HTTP os botões de copiar continuam funcionando, pela alternativa descrita em [Funcionalidades da interface](#funcionalidades-da-interface).

## Scripts disponíveis

| Comando | O que faz |
|---------|-----------|
| `npm run dev` | Servidor de desenvolvimento com hot reload (`vite --host 0.0.0.0`) |
| `npm run build` | Checa os tipos (`tsc --noEmit`) e gera o build de produção em `dist/` |
| `npm run preview` | Serve o build de `dist/` localmente para conferência (`vite preview --host 0.0.0.0`) |

## Build, CI e deploy

**Integração contínua.** O workflow [`build.yml`](.github/workflows/build.yml) roda a cada push ou pull request na branch `main`: faz checkout, configura o Node 20, executa `npm install` e `npm run build`. Um erro de tipos do TypeScript derruba o build. Como o repositório não versiona `package-lock.json`, a CI usa `npm install` (e não `npm ci`), então as versões das dependências seguem os intervalos do `package.json` e podem variar entre execuções.

**Deploy.** O arquivo [`render.yaml`](render.yaml) descreve um site estático no [Render](https://render.com):

```yaml
services:
  - type: web
    name: calculadora-proporcionais-vitalnet
    runtime: static
    buildCommand: npm install && npm run build
    staticPublishPath: ./dist
    headers:
      - path: /*
        name: X-Robots-Tag
        value: noindex, nofollow, noarchive
    routes:
      - type: rewrite
        source: /*
        destination: /index.html
```

O bloco `headers` envia `X-Robots-Tag: noindex, nofollow, noarchive` em todas as respostas, reforçando a `<meta name="robots">` do `index.html` para que buscadores não indexem a ferramenta interna. Se publicar em outra hospedagem, replique esse cabeçalho.

Para publicar, crie um *Blueprint* no Render apontando para este repositório. Qualquer hospedagem de arquivos estáticos (Netlify, Vercel, GitHub Pages, Nginx etc.) também serve: publique o conteúdo de `dist/`. Como o app tem uma única rota, a regra de rewrite é opcional.

## Variáveis de ambiente

A aplicação lê uma única variável, **opcional**. O Vite só expõe variáveis com prefixo `VITE_` e as **embute no JavaScript durante o build**, então ela precisa existir no momento de `npm run build` (no Render, em *Environment*) e vale para aquele build.

| Variável | Obrigatória | Função |
|----------|:-----------:|--------|
| `VITE_ACCESS_NOTIFY_URL` | Não | URL que recebe um aviso de acesso (`POST`, sem corpo) quando o app é aberto. Sem a variável, nada é enviado. |

Exemplo para desenvolvimento local, em um arquivo `.env.local` (não versionado; o repositório não traz `.env.example`):

```bash
VITE_ACCESS_NOTIFY_URL=https://exemplo.interno/aviso-de-acesso
```

Comportamento do aviso:

- É enviado no máximo **uma vez por sessão do navegador**. A sessão é marcada (chave `vitalnet-notified` no `sessionStorage`) **antes** do envio, então uma falha não gera reenvios.
- A requisição é um `POST` com `keepalive` e `mode: "no-cors"`, **sem corpo e sem dados da simulação ou do cliente**. Como o app não lê a resposta, o endpoint **não precisa configurar CORS**.
- Só valores que começam com `http://` ou `https://` são aceitos; qualquer outro valor é ignorado.
- Falhas são ignoradas em silêncio e não há nova tentativa na mesma sessão. Se o endpoint estiver fora do ar, aquele acesso não é registrado.
- Como a URL vai embutida no código publicado, **qualquer pessoa que abra o site consegue lê-la**. Não use endereços com token ou segredo.

## Como alterar as regras de negócio

Todas as regras ficam em `src/App.tsx`:

| O que mudar | Onde |
|-------------|------|
| Divisor comercial (`30`) | Chamadas `safe(m / 30)` e `safe(difference / 30)` em `calc`, e os textos de explicação e de mensagem |
| Múltiplo de arredondamento (`5`) | Função `round5` |
| Taxa de boleto (`R$ 1,20`) | Constante `fee = 1.2` em `calc` (modo `vencimento`), mais as ocorrências literais `R$ 1,20` nas mensagens, no modal e na tela de resultado |
| Teto de dias futuros na Reativação (30) | Constante `MAX_FUTURE_DAYS` |
| Valores monetários de exemplo | Objeto `DEFAULTS` |
| Datas de exemplo (relativas a hoje) | Função `getDefaultDates` |
| Textos por canal (`whatsapp`, `protocolo`, `formal`) | Objeto `messagesByChannel` (`useMemo`) |
| Limite do histórico (60) | Constante `HISTORY_LIMIT` |
| Tempo de exibição dos avisos (4,5 s) | `setTimeout(..., 4500)` no efeito de `toast` |
| Variável do aviso de acesso | `VITE_ACCESS_NOTIFY_URL`, no efeito "Aviso de acesso" de `App` (tipo em `src/vite-env.d.ts`) |
| Intervalo de checagem da virada do dia (60 s) | `setInterval(check, 60000)` no efeito de `currentDay` |
| Chaves de armazenamento | `localStorage`: `"vitalnet-proportional-history"` e `"vitalnet-proportional-channel"`; `sessionStorage`: `"vitalnet-notified"` |
| Cores e tipografia | Variáveis `:root` em `src/index.css` |

Ao mudar uma regra, ajuste também os textos do modal "Como funciona o cálculo" e das mensagens, para que a explicação continue batendo com a conta.

## Privacidade e armazenamento de dados

- **Cálculos locais no navegador.** Todo o cálculo roda localmente no navegador do atendente, sem envio de dados financeiros ou cadastrais de clientes a servidores externos.
- **Aviso de acesso opcional.** Se a variável de ambiente `VITE_ACCESS_NOTIFY_URL` estiver definida no build, o app dispara uma vez por sessão um `POST` sem corpo para essa URL. Nenhum dado da simulação ou do cliente é enviado; o que o receptor registra (como data, hora e IP) depende do próprio endpoint. Detalhes em [Variáveis de ambiente](#variáveis-de-ambiente).
- **Não indexação.** O `index.html` traz `<meta name="robots" content="noindex, nofollow, noarchive">` e o `render.yaml` envia o cabeçalho `X-Robots-Tag` equivalente, para que o site não apareça em buscadores. Isso não é controle de acesso: quem tiver o endereço consegue abrir o app.
- **Preferências e histórico local.** O histórico fica armazenado exclusivamente no `localStorage` do navegador em uso na chave `vitalnet-proportional-history` (guardando apenas tipo de cálculo, data, total e resumo numérico, sem nome, CPF ou contrato), e a aba de mensagem selecionada é lembrada na chave `vitalnet-proportional-channel`. O histórico guarda também o resumo do cálculo (dias, valor bruto e valor arredondado).
- Em computadores compartilhados, use **Limpar tudo** na gaveta de histórico ao fim do turno. O histórico não sincroniza entre aparelhos.
- Em abas anônimas ou com o armazenamento bloqueado, o app continua funcionando normalmente, apenas sem persistir histórico ou preferência de aba.
- A única chamada externa padrão é o carregamento das fontes do Google Fonts.

## Limitações conhecidas

- **Sem testes automatizados.** A CI valida apenas tipos e build. Confira qualquer mudança nas fórmulas com os exemplos deste README.
- **Fontes dependem de internet.** Sem acesso ao Google Fonts, o navegador usa fontes de sistema e o layout continua funcional.
- **`public/favicon.svg` é redundante.** O Vite está configurado com `publicDir: "images"`, então só o conteúdo de `images/` é copiado para o build. A pasta `public/` pode ser removida, ou então o `publicDir` revisto.
- **Feriados e finais de semana não são calculados.** O operador informa a data efetiva do bloqueio, e a aplicação não consulta calendário.
- **Valores fixos no código.** Taxa de boleto, divisor e arredondamento não são configuráveis pela interface (veja a seção anterior).
- **Repositório sem `.gitignore` e sem `package-lock.json`.** Há risco de versionar `node_modules/` e `dist/` por engano, e as versões das dependências não ficam travadas (por isso a CI usa `npm install`).
- **Sem arquivo de licença.** O código não declara licença; o uso é restrito à empresa.
- **Histórico sem edição.** Só é possível salvar e limpar tudo; não há exclusão individual nem reabertura de uma simulação salva.
- **Aviso de acesso expõe a URL.** A `VITE_ACCESS_NOTIFY_URL` vai no bundle público (veja [Variáveis de ambiente](#variáveis-de-ambiente)).
- **Reativação não exige ordem de datas.** Datas fora do fluxo normal geram apenas aviso, para que o operador possa tratar casos excepcionais.

## Boas práticas de atendimento

- Antes de atender um cliente real, use **`Limpar campos`** para que valores de exemplo não permaneçam por engano.
- Confira o **bloqueio efetivo** no sistema (fins de semana e feriados deslocam a data) antes de preencher a Reativação.
- Para **desbloqueios** ou dias de uso fora do período normal, use o campo de dias adicionais manuais e confirme a conta no modal.
- No **Upgrade de plano**, confirme a renovação contratual de 12 meses e solicite a documentação do titular antes de gerar o link de assinatura, como indica o script automático. No **Downgrade**, confira o desconto aplicado à próxima mensalidade e o alerta de crédito excedente, quando exibido.
- Use **`Copiar p/ Protocolo`** para registrar rapidamente os valores bruto e arredondado no atendimento do Voalle, e envie ao cliente o texto das abas **WhatsApp** ou **Formal / E-mail**.
- Use **`Como funciona o cálculo`** para explicar ao assinante como o valor foi composto e para treinar novos colaboradores.
- Revise valores e datas na mensagem antes de enviá-la ao cliente.

## Créditos

Desenvolvido por **Giliel** para a **Vital Net Telecom**. Uso interno. O repositório não define licença de uso externo.
