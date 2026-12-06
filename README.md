# Delivery OS Hub

Desenvolva o sistema profissional, moderno e responsivo para os cenários abaixo:

sistema PWA chamado Delivery OS.

**Dashboard**
- Receita diária
- Lucro real
- Custos
- Quilometragem
- Tempo parado
- Ranking de aplicativos
- Mapa de calor de entregas
- Histórico completo

**Mobile**
- GPS automático
- Rotas
- Navegação
- Financeiro
- Abastecimento
- Manutenção
- IA
- Scanner OCR
- Relatórios

**Web**
- Dashboard completo
- Relatórios em PDF
- Exportação para Excel
- Controle financeiro
- Agenda de manutenção
- Planejamento de metas
- Comparação entre meses

**Diferencial**

A maior parte dos aplicativos existentes controla apenas ganhos ou apenas despesas. Um sistema que una GPS automático, gestão financeira, manutenção do veículo, análise de desempenho e inteligência artificial entregaria uma visão completa da atividade do entregador, algo que hoje é raro no mercado.

Esse tipo de plataforma também pode evoluir para um modelo de assinatura (SaaS), com aplicativo para Android/iOS e painel web para acompanhar relatórios detalhados.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/6ea0ef38-a00c-43ce-8d64-e281368be399).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Stack

- **Framework:** [TanStack Start](https://tanstack.com/start) (React + SSR)
- **Build:** Vite + Nitro (preset `node-server`)
- **Backend:** Supabase (auth, banco de dados, storage)
- **PWA:** Service Worker com atualização automática (`vite-plugin-pwa`)
- **Deploy:** GitHub Actions → VM própria (Docker + Nginx Proxy Manager)

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Build de produção

```bash
npm run build
```

Gera a pasta `.output/`:
- `.output/public/` — assets estáticos (JS, CSS, imagens, manifest do PWA)
- `.output/server/index.mjs` — servidor Node (SSR + API routes)

## Integração de GPS com app nativo

O rastreador da jornada aceita pontos enviados por uma WebView Android/iOS. O app nativo pode
usar `window.postMessage` ou disparar um `CustomEvent` chamado `deliveryos:gps` com este formato:

```json
{
  "type": "deliveryos:gps",
  "payload": {
    "latitude": -23.55052,
    "longitude": -46.633308,
    "accuracy": 12,
    "timestamp": 1791244800000
  }
}
```

Também são aceitos `lat`, `lng` e uma data ISO em `at`. Coordenadas, precisão e data são
validadas antes do cálculo. Quando chega o primeiro ponto nativo válido, o GPS do navegador é
desativado para impedir captura duplicada.

Ao iniciar, finalizar ou zerar uma jornada, a aplicação envia ao host React Native uma mensagem
com o tipo `deliveryos:trip-command` e os comandos `start`, `finish` ou `reset`. Os mesmos dados
são publicados como `CustomEvent` para outros tipos de WebView.

## Precisão e estabilidade do GPS

A captura no navegador solicita alta precisão e posições novas, sem reutilizar o cache. O rastreador processa cada leitura recebida, sem descartar amostras por um intervalo fixo; a frequência efetiva depende do dispositivo e do sistema operacional.

- Valida coordenadas, precisão e horário; descarta leituras anteriores à jornada, com mais de 60 segundos ou mais de 5 segundos no futuro.
- Rejeita deslocamentos que implicariam velocidade média acima de 180 km/h.
- Filtra oscilações usando a precisão informada pelo sensor, com um mínimo de 3 metros. Mantém a última posição aceita como referência para acumular deslocamentos lentos e preservar curvas curtas quando o sinal é preciso.
- Soma distâncias sem arredondar cada amostra, evitando erro acumulado.
- Após um intervalo superior a 60 segundos entre posições aceitas, estabelece uma nova referência sem somar um trajeto desconhecido. A quilometragem desse intervalo pode ficar subestimada.
- Prioriza a captura nativa após uma leitura válida, interrompendo a captura do navegador. A troca de sensores não soma a diferença entre suas estimativas de posição.

Esses filtros se aplicam às coordenadas capturadas pelo navegador e pela ponte nativa. A integração externa que fornece contadores de quilometragem mantém seu cálculo próprio.

A precisão real depende do aparelho, das permissões e da recepção do sinal. Alta precisão pode aumentar o consumo de bateria; captura em segundo plano depende do suporte do aplicativo nativo e do sistema operacional. Ainda é necessário avaliar o resultado em percursos reais, incluindo curvas, paradas e períodos sem sinal.

### Troca automática entre integração e navegador

Se uma jornada for iniciada com integração cadastrada, mas sem leitura válida nos últimos 30 segundos, o PWA seleciona imediatamente o GPS do navegador. Durante a jornada, verifica a integração a cada 5 segundos e troca para o navegador quando a última leitura ultrapassa 30 segundos. Isso também vale para a ponte GPS nativa; leituras válidas de um aparelho parado mantêm a conexão ativa, mesmo sem deslocamento.

Quando chegam leituras externas recentes, o sistema retorna à integração e interrompe a captura do navegador. A reconexão estabelece uma nova base do contador, sem importar a quilometragem acumulada durante o fallback. Leituras com atraso de rede aguardam uma base posterior ao último ponto do navegador antes de voltar a somar distância. O dispositivo integrado permanece identificado durante a troca, evitando misturar contadores de aparelhos diferentes. Pode haver subcontagem nos intervalos sem sinal e na transição entre fontes.

As pausas suspendem a captura do navegador e a soma de distância; finalizar a jornada interrompe a captura. O resumo da jornada preserva a fonte e as referências de tempo necessárias para uma reconexão após recarregar a página, sem persistir coordenadas exatas.

A tela informa qual fonte está selecionada. Se a localização estiver bloqueada ou falhar, apresenta a orientação e o botão **Tentar ativar GPS deste dispositivo**. A troca automática não concede permissões: o usuário precisa autorizar a localização em um contexto seguro (HTTPS). A negativa de permissão não gera novas solicitações periódicas; uma nova tentativa depende da ação do usuário.

**iPhone:** mantenha o PWA aberto. O iOS pode suspender a localização, os temporizadores e as consultas em segundo plano ou com a tela bloqueada. Ao voltar ao aplicativo, o PWA reavalia a integração e reinicia a captura do navegador quando necessário. A implementação não garante rastreamento contínuo em segundo plano e ainda precisa de validação em um iPhone real.

### Validação das melhorias

A validação da troca automática inclui 81 testes, cobrindo indisponibilidade inicial, expiração de leituras, reconexões com atraso, prevenção de dupla contagem, recarga da página, pausas, GPS parado e mensagens da interface. O build de produção, a checagem TypeScript e o ESLint dos módulos de GPS alterados também são verificados. O lint global tem pendências preexistentes. Os testes automatizados não substituem a avaliação de precisão e permissões em dispositivos reais.

Para executar as suítes existentes com o carregador TypeScript disponível nas dependências instaladas:

```bash
node --import tsx --input-type=module -e 'for (const file of ["gps-failover", "gps-filter", "gps-ingestion", "integrated-gps-point", "integrated-trip", "metrics", "operation-time", "trip-sync"]) await import(`./src/lib/${file}.test.ts`); await import("./src/components/GpsTrackingStatus.test.tsx")'
```

## Controle de módulos da Administração

Ao ativar ou desativar um módulo, o menu e a tela correspondente são atualizados na sessão que salvou a configuração, sem recarregar o PWA. A disponibilidade global vale para usuários, administradores e superadministradores. A Administração continua acessível ao superadministrador para reativar módulos, inclusive quando todos os demais estiverem desabilitados.

Outros dispositivos consultam a configuração a cada 15 segundos enquanto o aplicativo está aberto e conectado. O PWA também consulta ao abrir uma tela, voltar ao primeiro plano e recuperar a conexão, mesmo que exista um cache recente. Dispositivos offline mantêm a última configuração conhecida até poderem consultar o servidor; o sistema operacional pode suspender consultas em segundo plano.

O bloqueio remove o módulo dos menus de desktop e celular e substitui seu conteúdo por um aviso ao acessar a URL diretamente. Os botões de ação da tela também ficam ocultos. A navegação de retorno usa um módulo disponível, em vez de enviar sempre para um Dashboard que pode estar desativado. As regras de autenticação e de acesso a dados do backend continuam independentes da disponibilidade visual dos módulos.

A correção inclui testes de desativação e reativação, todos os papéis, URLs diretas, resposta antiga em andamento, falha ao salvar, cache restaurado, retorno ao primeiro plano e reconexão. Para executar esses testes:

```bash
node --import tsx src/lib/system-access.test.ts
```

## Como funcionam as atualizações

### Deploy do servidor (automático)

Todo push na branch `main` — seja feito localmente ou sincronizado a partir do Lovable — dispara o workflow `.github/workflows/deploy.yml`, que:
1. Builda o projeto no runner do GitHub (não na VM — evita problemas de memória)
2. Sincroniza `.output/` para a VM via rsync/SSH
3. Recria o container (`docker compose up -d --force-recreate`), aplicando o código novo

Não é necessário nenhum passo manual — só dar push. Acompanhe o progresso na aba **Actions** do repositório.

### Atualização do app no navegador (PWA — automática)

O app registra um Service Worker com `autoUpdate`. Quando há uma versão nova publicada:
- O navegador do usuário detecta e baixa os arquivos novos em segundo plano
- O novo Service Worker assume o controle imediatamente (`skipWaiting` + `clientsClaim`), sem exigir fechar o app manualmente
- O usuário vê a versão atualizada na próxima navegação ou reload — geralmente em poucos segundos após o deploy

### O que **não** é automático

- **Lock file desatualizado:** se novas dependências forem adicionadas ao `package.json`, é preciso rodar `npm install` localmente e commitar o `package-lock.json` atualizado — senão o `npm ci` do CI falha.
- **Mudanças de infraestrutura:** configuração do Nginx Proxy Manager, regras de firewall (`firewalld`) e domínio/DNS são feitas manualmente na VM, fora do pipeline de deploy.

## Arquitetura de deploy (detalhada)

Ver [`DEPLOY.md`](./DEPLOY.md) para a documentação completa da arquitetura de deploy, incluindo o histórico de problemas resolvidos (bug de bundling do TanStack Start, configuração de firewall, etc.) — útil como referência caso algo semelhante aconteça de novo.

## Deploy manual (fallback)

Se precisar fazer deploy sem passar pelo GitHub Actions, direto na VM:
```bash
cd /home/opc/delivery-os-hub
git pull origin main
docker compose up -d --force-recreate
```
Isso só reinicia o container com o que já estiver sincronizado em `output/` — não builda nada. Para builds manuais, veja os comandos de referência em `DEPLOY.md`.

## Desafios e bonificações por aplicativo

Em **Metas**, cadastre o aplicativo, a descrição, a validade, a quantidade de entregas
ou receita necessária e o valor da bonificação. O progresso considera entregas concluídas
do aplicativo no intervalo informado; metas de receita incluem a **Gratificação do cliente**
(antigo campo Gorjeta, mantido na coluna `tip` para preservar os dados existentes).
Regras particulares de cada plataforma devem ser conferidas no aplicativo de origem.

Ao atingir a meta, o banco credita automaticamente a bonificação uma única vez na receita
e no lucro do dashboard, financeiro e relatórios. A data contábil é a data da validação
pelo servidor, inclusive para entregas sincronizadas depois de uso offline ou desafios
cadastrados após as entregas. Isso não confirma um pagamento externo pelo aplicativo.
Desmarque **Creditar automaticamente ao atingir a meta** para confirmar manualmente
o recebimento e informar sua data efetiva.
Cada desafio possui um único recebimento, que pode ser estornado. O estorno desativa
a automação desse desafio; para reativar, edite-o e marque novamente a opção. Alterações
ou exclusões posteriores das entregas não estornam créditos existentes: confira e estorne
o desafio quando necessário. Não registre como
bonificação um valor já incluído nos ganhos de uma entrega. Desafios recebidos não podem
ser editados ou excluídos sem estornar antes.

A visão por aplicativo inclui as bonificações recebidas no período, inclusive quando não
há entregas naquele período. Quantidade de entregas, distância, ticket médio de entregas,
metas pessoais e progresso dos desafios não recebem entregas fictícias. Gráficos,
ranking de entregas e detalhamentos históricos de operação continuam específicos às
entregas e são identificados como sem bonificações. O relatório de composição da receita
lista e exporta os recebimentos separadamente; a exportação da seleção por aplicativo
identifica cada linha como entrega ou bonificação.

**Ativação do banco:** aplique `supabase/migrations/20261101090000_app_challenges.sql`
e depois `supabase/migrations/20261104090000_automatic_app_challenges.sql`
no projeto Supabase antes de publicar esta versão. A segunda migração ativa a automação
nos desafios existentes sem recebimento e credita imediatamente os elegíveis, na data
da migração. Recebimentos já registrados são preservados. Revise os desafios pendentes
antes da aplicação, inclusive estornos antigos que ainda não tinham uma opção de automação. A migração cria `app_challenges`,
políticas de acesso por usuário, validações e a assinatura Realtime. A automação usa
gatilhos transacionais, bloqueio por desafio, índice de progresso e reconciliação autenticada
ao consultar os desafios, sem depender da tela de Metas aberta. Não exige alterações
na tabela de entregas nem reescrita dos valores existentes. Sem a migração ou sem conexão,
a interface avisa que as bonificações estão indisponíveis; não considere os totais completos.
As alterações de desafios e confirmações de pagamento exigem conexão.

Teste das regras e da apresentação por aplicativo:

```bash
node --import tsx --input-type=module -e 'await import("./src/lib/app-challenges.test.ts"); await import("./src/components/AppPerformance.test.tsx")'
```


Teste isolado da automação no PostgreSQL (não acessa produção):

```bash
npm install --prefix /tmp/delivery-db-validation --no-save --no-audit --no-fund @electric-sql/pglite
PGLITE_MODULE_PATH=/tmp/delivery-db-validation/node_modules/@electric-sql/pglite/dist/index.js node scripts/test-app-challenges-db.mjs
```

O teste cobre metas de quantidade e receita com gratificações, normalização do aplicativo,
entregas em rota e fora da validade, repetição sem duplicidade, confirmação manual,
estorno, reativação, proteção de créditos e isolamento entre contas com RLS.


## Segurança, desempenho e testes

As proteções e otimizações compartilhadas, os cenários verificados e os limites da
validação estão em [SECURITY_REVIEW.md](./SECURITY_REVIEW.md). Para executar os testes:

```sh
npm ci
npm test
npm run typecheck
npm run test:db
npm run build
```

Os testes de banco usam PostgreSQL embarcado e não acessam o Supabase remoto.
Antes de publicar essas correções, aplique as duas migrações de segurança indicadas
no documento sobre a instalação existente. O push/deploy do frontend não aplica
migrações automaticamente.


## Jornada compartilhada entre dispositivos

Com a mesma conta autenticada, iniciar, pausar, retomar e finalizar a jornada atualiza
os outros dispositivos por Realtime. Uma consulta de recuperação a cada cinco segundos,
ao recuperar a conexão e ao voltar para a tela mantém o estado mesmo sem o canal ao vivo.
O navegador precisa estar aberto e conectado; o iOS pode suspender atividade em segundo
plano e revalida ao retornar.

A finalização fica registrada no snapshot compartilhado: mensagens atrasadas não reabrem
a jornada nem encerram uma jornada nova. O salvamento do histórico também fecha o snapshot,
mesmo se uma navegação interromper a fila do dispositivo original. Rascunhos de histórico
pendentes continuam apenas no dispositivo responsável até serem salvos. Falhas de rede
ou de atualização do servidor aparecem nas telas Entregas e Financeiro com **Tentar sincronizar**.

**Ativação:** aplicar `supabase/migrations/20261106090000_active_journey_sync.sql` sobre uma
instalação que já tenha `active_work_journeys` e `work_journeys`. A mesma migração está
registrada como `drizzle/migrations/0010_active_journey_sync.sql` para o fluxo Drizzle/Lovable.
Use o fluxo de migrações adotado pelo projeto; não é necessário executá-la pelos dois.
Ela registra a tabela no Realtime quando a publicação existe e restringe escritas à RPC
que valida conta, jornada e operação. Atualize/reabra o aplicativo nos demais dispositivos:
versões anteriores que escrevem diretamente na tabela não podem continuar sincronizando.
O push do frontend não substitui a aplicação da migração.

`npm test` cobre ordenação de requisições, respostas atrasadas, reconexão e troca de conta.
`npm run test:db` inclui dois clientes simulados usando PostgreSQL local para verificar
os botões de início/fim, mensagens antigas, concorrência de inícios, encerramento pelo
histórico, isolamento por conta e configuração da publicação. Não substitui a confirmação
em dois aparelhos reais com a migração aplicada.

### Entregas: carregamento e registro rápido

A tela consulta o período selecionado no banco e carrega o histórico em blocos de
20 registros. **Tudo** libera a consulta sem limite de datas, mantendo a paginação.
Os indicadores de aprendizagem usam uma projeção reduzida do mês e dos 56 dias
anteriores ao início dele; jornadas que atravessam a meia-noite continuam incluídas
nos cálculos por intervalo. Financeiro também filtra entregas pelo período escolhido.

O modo **Rápido** oferece aplicativos, valores frequentes, incrementos e conserva o
último pagamento escolhido. O modo **Completo** mantém endereços, paradas e mapa.
Formulário, resumo, mapa e histórico têm estado separado. Rotas repetidas e endereços
usam cache limitado em memória; o cálculo automático aguarda 600 ms e a geocodificação
respeita uma fila de uma chamada por segundo. Coordenadas não são persistidas por
esse cache.

A medição de uma entrega usa a diferença dos contadores da mesma jornada e desconta
pausas. Sugestões exigem leitura recente; **Medir esta entrega** define uma referência
explícita quando não há uma referência segura. **Cheguei no restaurante** e **Entregue**
capturam uma posição nova. Finalizar pelo histórico preserva os quilômetros informados.
O registro rápido funciona offline pela fila local, que sincroniza ao reconectar.

O scanner aceita JPG, PNG e WebP de até 6 MB, reduz a imagem localmente e só a envia
quando **Ler imagem** é acionado. Os campos extraídos são revisáveis antes da aplicação
ao formulário; a leitura nunca salva uma entrega automaticamente. Usa a integração
`LOVABLE_API_KEY` no servidor e a quota autenticada já compartilhada com o scanner de
combustível. A chave não está configurada neste ambiente de desenvolvimento; a
integração foi validada com respostas simuladas, sem chamar o provedor real.

Validação: `npm test`, `npm run typecheck`, `npm run build` e `npm run test:db`.
O teste móvel isolado `python scripts/smoke-deliveries.py` requer Python Playwright,
Chromium e o servidor Vite na porta 3005 (`npm run dev -- --host 0.0.0.0 --port 3005`).
Ele intercepta serviços externos e verifica paginação, taxas, pagamento e gravação
online/offline. `SMOKE_BASE_URL` permite alterar a URL local. Não substitui a validação
de GPS em aparelhos reais nem a leitura de comprovantes pelo provedor de IA.

A sincronização também compara o histórico de pausas ao proteger comandos contra
respostas atrasadas. Pausar/retomar avançam a versão mesmo se o relógio local voltar
ou dois comandos ocorrerem no mesmo milissegundo. Um comando antigo rejeitado pela
RPC adota o estado confirmado no servidor, evitando manter uma pausa já encerrada
em outro dispositivo. Os testes com dois clientes PostgreSQL cobrem início, pausa,
retomada, reconexão com pausa antiga e finalização. A publicação da versão atual e
a migração de sincronização descrita acima continuam necessárias para uso entre
aparelhos; esta correção não acrescenta outra migração.

Se o aviso de sincronização aparecer ao abrir Entregas, verifique a mensagem específica:
ela distingue banco sem função/tabela, sessão expirada, permissões e conexão. A consulta
inicial também sincroniza o estado dos botões, mesmo sem uma jornada local ativa.
Jornadas locais antigas recebem identidade e versão antes do envio, mantendo distância,
pausas e histórico pendente. Rascunhos recuperados são persistidos com a mesma identidade.

O workflow `.github/workflows/deploy.yml` publica o aplicativo, mas **não aplica SQL**.
Execute `scripts/check-journey-sync.sql` no SQL Editor do projeto Supabase usado pelo
aplicativo para conferir tabelas, função, publicação e políticas sem alterar dados.
Se as tabelas já existem e a função está ausente, aplique
`supabase/migrations/20261106090000_active_journey_sync.sql`. Se alguma tabela estiver
ausente, confira primeiro as dependências Drizzle `0000`, `0001` e `0004`; não execute
novamente migrações já aplicadas. Este ambiente não dispõe de uma conexão administrativa
com o banco de produção; testes locais não comprovam que a migração foi aplicada nele.

Em Nova entrega, **Iniciar entrega** é a ação principal nos modos Rápido e Completo.
Ela registra horário e tenta capturar o ponto inicial automaticamente pelo GPS,
preservando a coleta manual já informada. Se a localização estiver indisponível,
o início é salvo sem coordenadas e aparece um aviso; nenhum ponto é inventado.
A captura automática exige HTTPS (ou localhost) e permissão de localização do PWA.

Não há botões de definir ponto inicial/final nem de concluir em Nova entrega.
O card **Em rota** oferece **Adicionar ponto adicional**, **Editar paradas**,
**Entrega concluída** e a conclusão com GPS. Salvar pontos mantém a rota em aberto;
a conclusão atualiza o mesmo registro. Pontos adicionais e o destino continuam
editáveis. A medição de GPS respeita a jornada e suas pausas.

No modo **Rápido**, o valor informado é o valor recebido: taxa e gratificação
preenchidas no modo Completo não são aplicadas. O registro grava taxa e gorjeta
zeradas nesse modo; o modo Completo mantém seus ajustes explícitos.

Os pontos salvos por endereço passam pela geocodificação para alimentar o trajeto
encadeado. O cálculo também recupera coordenadas numéricas em texto e pontos antigos
que só tenham endereço, preservando a coleta inicial e a ordem dos horários.
Capturas GPS buscam rua, número e cidade; registros antigos que exibiam coordenadas
são resolvidos na exibição. Sem conexão ou sem resposta do serviço, os pontos GPS
continuam salvos e a tela informa que o endereço está indisponível. As consultas de
geocodificação compartilham cache e fila limitada; os testes de interface usam mapas
simulados e não comprovam a disponibilidade do serviço público em aparelhos reais.

### Interface de Entregas

A tela prioriza os controles da jornada, Nova entrega e o histórico. Totais,
meta diária, inteligência de entregas, pontos encadeados e análises de tempo
ficam nos módulos de visão geral (Dashboard/Financeiro). Entregas não monta mais
o resumo duplicado nem consulta metas e a janela de aprendizagem só para exibi-lo.

Em telas largas, formulário e histórico ficam lado a lado; no celular e tablet,
em uma coluna. Entregas Em rota têm destaque visual e ações sempre visíveis.
**Ver percurso** só monta os pontos/endereço ao expandir; rotas sem pontos não
exibem um painel vazio. Leitura por imagem e ajustes GPS ficam em seções opcionais.
O mapa só é montado no modo Completo, com a rota expandida e pontos disponíveis.
A paginação de 20 registros e os fluxos de início, paradas e conclusão permanecem.

O smoke test móvel também verifica ausência de consultas duplicadas do resumo e
larguras de 320, 390, 768 e 1440 pixels, nos modos Rápido e Completo, sem rolagem
horizontal. São verificações com serviços simulados; não constituem medição de
bateria, consumo de dados ou desempenho em todos os modelos de aparelhos.

### Validação transversal dos módulos

A barra de filtros e ações fica no conteúdo, abaixo do cabeçalho, para que títulos,
menu e configuração do veículo permaneçam visíveis em tablet e celular. Campos
padrão e filtros de período têm áreas de toque maiores no celular; campos revisados
de Financeiro, Manutenção, Metas e Scanner têm rótulos associados e teclado adequado.

Manutenção valida números no padrão brasileiro (incluindo odômetro com milhar),
datas e próximo serviço antes de enviar. Erros de salvamento mantêm os campos para
nova tentativa. Scanner aceita vírgula decimal na revisão e preserva ponto decimal
com três casas em litros/preço retornados pelo OCR. A meta diária rejeita valores
inválidos/negativos e mantém o rascunho se o servidor recusar a atualização.
O formato de duração arredonda o total antes de separar horas/minutos; não mostra
mais `1h 60min`. O filtro Tudo inclui registros anteriores a 2020 e as datas
personalizadas são ajustadas para impedir intervalos invertidos.

Além de `npm test`, `npm run typecheck`, `npm run build` e `npm run test:db`, execute
`SMOKE_MODULES_ONLY=1 python scripts/smoke-deliveries.py` com o servidor local ativo
(`SMOKE_BASE_URL` permite outra porta). O teste abre Dashboard, Entregas, Financeiro,
Manutenção, Metas, Scanner e Relatórios em 320/768/1440 px, verifica filtros e
simula erro/repetição de salvamento de manutenção. Usa conta, banco e mapas
simulados; não altera produção nem comprova a disponibilidade de OCR/GPS reais.

### Quilometragem e pontos encadeados

Quilômetros registrados são a base comum dos indicadores financeiros (receita/km,
combustível, reserva e lucro). No Dashboard, **Quilometragem** mostra essa mesma base;
o encadeamento é exibido separadamente como estimativa, com aviso de aproximação ou
cobertura parcial. Ele não substitui a soma registrada nem altera entregas antigas.

O encadeamento usa horário dos pontos e data civil de São Paulo. Remove somente
repetições consecutivas, conserva retornos posteriores ao mesmo lugar e não inventa
um deslocamento entre entregas de dias distintos. Uma única entrega atravessando a
meia-noite mantém seus pontos conectados. Paradas sem localização interrompem a
sequência; não se calcula um atalho passando por cima delas. O total retornado pelo
serviço de ruas é usado sem limitar artificialmente trechos ou somar pernas já
arredondadas. Sem serviço de ruas, a aproximação é identificada na tela.

Na conclusão manual ou por GPS, quilômetros positivos já informados são preservados.
Quando não há distância, os pontos completos podem gerar uma estimativa; sem pontos
suficientes, não se inventa quilometragem. Capturas GPS mantêm seu horário mesmo se
a geocodificação demorar e continuam válidas quando o nome da rua não está disponível.
O preço médio de combustível considera litros e total pago; sem volumes válidos,
usa os preços legados disponíveis ou o padrão existente. Odômetro ausente não é
interpretado como zero para fabricar um intervalo de manutenção.

`npm test` inclui cenários de múltiplos dias, UTC/meia-noite, retornos, paradas
incompletas, trechos longos por ruas, trajetos curtos e coerência das métricas.
`SMOKE_MODULES_ONLY=1 SMOKE_CHAIN_METRICS=1 python scripts/smoke-deliveries.py`
verifica no navegador a separação entre quilômetros registrados e mapa estimado,
além da abertura responsiva dos módulos. Os mapas são simulados; isso não valida
a precisão de um rastreador físico nem a disponibilidade do provedor público.

### Separação dos modos de entrada

**Rápido** monta apenas aplicativo, valor e seus atalhos. Scanner, editor de paradas,
campos financeiros detalhados, ajustes GPS e mapa ficam no modo **Completo**.
Alternar para Rápido recolhe o editor; os dados completos permanecem no rascunho ao
alternar de volta, mas não são enviados por uma entrega rápida. Nesse modo, o início
GPS é capturado automaticamente e os campos de distância/tempo ocultos não são usados.
A forma de recebimento usual continua sendo aplicada.

A preferência só é exibida após restaurar o rascunho da conta. Navegar para outro
módulo grava a escolha pendente sem esperar o debounce; alterações comuns dos campos
continuam agrupadas para evitar gravações a cada tecla. O OCR não muda o modo sozinho,
e o scanner é desmontado ao sair de Completo para descartar respostas atrasadas.
`SMOKE_INITIAL_MODE=full` permite testar a restauração de Completo no smoke test,
além da alternância, preservação do rascunho e retorno à tela no modo escolhido.

### Layout de Metas

Metas organiza o conteúdo em **Resumo**, **Planejamento** e **Desafios**. O resumo
abre primeiro, com progresso das metas cadastradas, análise e objetivo diário em
destaque. A explicação da meta diária pode ser expandida. Planejamento reúne o
formulário mensal e uma seção separada para a referência diária; Desafios mantém
as bonificações dos aplicativos. Abas inativas ficam ocultas sem desmontar seus
formulários e acompanhamento, preservando rascunhos e reconciliação de bonificações.

Editar uma meta seleciona Planejamento e posiciona o foco na receita. Campos têm
rótulos associados, controles maiores para toque e a navegação por abas funciona
com teclado. A rolagem de edição respeita a preferência por movimento reduzido.
Nenhuma regra de cálculo, sugestão ou gravação automática foi alterada.
`SMOKE_MODULES_ONLY=1 SMOKE_MODULE_NAMES=metas SMOKE_GOALS_LAYOUT=1 python scripts/smoke-deliveries.py`
valida metas simuladas atuais/encerradas, alternância, rascunho, foco, teclado e
larguras de 320/390/768/1440 px, sem salvar ou excluir metas durante a navegação.

Metas e desafios priorizam itens em andamento. **Finalizadas/Finalizados** permite
consultar os alcançados, recebidos ou vencidos sem apagar registros nem excluir
créditos dos relatórios. Uma meta mensal só é alcançada quando todos os objetivos
positivos configurados (receita, lucro e entregas) foram cumpridos; meses passados
ficam no histórico e planos futuros permanecem ativos. Desafios conquistados sem
recebimento mostram um aviso de bonificação pendente com acesso direto à lista,
que conserva confirmação, validação automática e estorno conforme as regras existentes.
A classificação é visual e reversível: correções nos registros atualizam o filtro;
nenhuma coluna de arquivamento ou migração de dados foi acrescentada.

### Dashboard: custos e tempo fora das entregas

Custos registrados somam abastecimentos, despesas e manutenções do período selecionado.
Carregamento e falha são mostrados explicitamente, com **Atualizar dados**, evitando
confundir consulta incompleta com custo zero. Os cards permitem quebra de texto e os
filtros se reorganizam em celulares estreitos para não cortar títulos/valores.

O cálculo de tempo combina histórico, rascunho da própria conta e leitura passiva
da jornada compartilhada. Assim, um Dashboard sem jornada no armazenamento local
consegue acompanhar o início em outro aparelho, descontando entregas e pausas sem
iniciar GPS nesse observador. Realtime e recuperação periódica revalidam o snapshot;
a consulta histórica não depende da jornada ativa atual. Uma rota ainda aberta
pode legitimamente ocupar a jornada inteira e deixar o tempo fora das entregas em
zero. Sem jornada, só se considera a espera informada nas entregas.

O Dashboard limita a consulta de entregas ao período e à janela necessária da meta
inteligente (56 dias antes do mês), incluindo intervalos de rotas em andamento.
O bloco de estatísticas reutiliza o cálculo existente em vez de montar um terceiro
observador. Relógios deixam de atualizar a tela enquanto ela estiver oculta e
revalidam ao retornar. Custos históricos usados por médias/reservas são preservados.

`SMOKE_MODULES_ONLY=1 SMOKE_MODULE_NAMES=dashboard SMOKE_DASHBOARD_CARDS=1 python scripts/smoke-deliveries.py`
valida R$ 151,75 de custos e 1h50 fora das entregas com jornada remota e pausa de
10 minutos, sem rascunho local. `SMOKE_COSTS_ERROR=1` simula falha nos custos para
verificar o aviso e a atualização. Os dados são simulados, sem alterações em produção.

### Performance do Financeiro

- Jornada, integração GPS e histórico ficam isolados dos formulários e resumos: as atualizações do rastreador não renderizam novamente todo o módulo.
- O relógio visual da jornada atualiza a cada 15 segundos e ao voltar à aba; a captura e sincronização GPS mantêm seu funcionamento.
- O histórico de jornadas renderiza 20 registros por vez, com **Carregar mais jornadas**. Os indicadores continuam usando todos os registros do período.
- Expanda **Rotas registradas pelo aplicativo** para consultar as rotas e abrir o mapa. Fechar a seção desmonta o mapa e interrompe as consultas periódicas de seus pontos; rotas finalizadas não fazem polling. Requisições de pontos recebem o sinal de cancelamento da consulta.
- A média histórica de preço do combustível é memorizada. O histórico necessário ao custo por km, às reservas de manutenção e às despesas diluídas é preservado.

Validação isolada em navegador (dados simulados, sem acessar produção):

```sh
SMOKE_BASE_URL=http://127.0.0.1:3040 SMOKE_MODULES_ONLY=1 SMOKE_MODULE_NAMES=financeiro SMOKE_FINANCE_PERFORMANCE=1 python scripts/smoke-deliveries.py
```

O cenário verifica paginação de 25 jornadas, ausência de consultas de rotas antes da expansão, mapa sob demanda, ausência de polling em rota finalizada, preservação do formulário e layout em 320/768/1440 px.

### Layout do Financeiro

O resumo financeiro permanece no topo. As abas **Lançamentos**, **Jornada e GPS** e **Veículo** separam as tarefas do dia a dia das configurações. Os painéis permanecem montados ao trocar de aba para preservar rascunhos e o rastreador da jornada. Usar um odômetro sugerido abre Lançamentos e posiciona o foco no campo preenchido.

O formulário de abastecimento mostra uma prévia do total, e os botões indicam o salvamento. Composição da receita e conexão do aplicativo de odômetro ficam em seções expansíveis. Campos têm rótulos associados, seletores e ações principais têm área de toque de pelo menos 44 px e as abas permitem navegação pelas setas do teclado.

Para validar layout, navegação e rascunhos em 320/390/768/1440 px com dados simulados:

```sh
SMOKE_BASE_URL=http://127.0.0.1:3050 SMOKE_MODULES_ONLY=1 SMOKE_MODULE_NAMES=financeiro SMOKE_FINANCE_LAYOUT=1 SMOKE_FINANCE_PERFORMANCE=1 python scripts/smoke-deliveries.py
```

### Edição independente de entregas em rota

Cada card do histórico mantém seus próprios estados de GPS, salvamento e pontos em edição. Abrir pontos adicionais ou concluir uma entrega não bloqueia as outras. Os rascunhos continuam separados por conta e agora também por entrega; o rascunho do formato anterior é restaurado no card correspondente.

Teste isolado com duas entregas em rota, sem serviços de produção:

```sh
SMOKE_BASE_URL=http://127.0.0.1:3060 SMOKE_INDEPENDENT_ROUTES=1 python scripts/smoke-deliveries.py
```

O cenário verifica edição simultânea, botões independentes durante a captura GPS, conclusão apenas da entrega selecionada e preservação do rascunho da outra após recarregar a página.

### Navegação e atualizações do PWA

O service worker é gerado pelo plugin de build depois da escrita dos arquivos do cliente e antes de o Nitro catalogar/comprimir os arquivos públicos. O precache inclui os chunks de todos os módulos, estilos, ícones e manifesto. Dessa forma, módulos ainda não visitados podem abrir offline após a instalação completa do cache; seus dados continuam sujeitos à disponibilidade do cache de consultas.

Uma atualização do worker aguarda o fechamento das abas antigas para ativar. Adquirir o primeiro controlador não recarrega a página. A recuperação de um chunk removido consulta o documento atual, limita o recarregamento a uma tentativa por minuto e não recarrega quando o dispositivo está offline ou o servidor não responde. As telas de erro oferecem ações em português para tentar novamente ou atualizar o aplicativo.

Validação de produção local (dados simulados, sem acessar produção):

```sh
npm run build
PORT=3072 HOST=0.0.0.0 node .output/server/index.mjs
# Em outro terminal:
SMOKE_BASE_URL=http://127.0.0.1:3072 SMOKE_PWA_NAVIGATION=1 python scripts/smoke-deliveries.py
```

O cenário espera a instalação do worker real e abre Manutenção, Financeiro e Metas offline pelo menu. Um contador de inicializações verifica que a primeira ativação e a navegação mantêm o mesmo documento. Em instalações existentes, a nova política passa a valer depois que o novo worker puder ativar, ao fechar todas as abas/janelas do PWA e abrir novamente.

### Validação de espera e quilômetros

No Dashboard, **Tempo fora das entregas** corresponde à espera/deslocamento dentro da jornada sem uma entrega iniciada, descontando as pausas. Rotas simultâneas são unidas para não duplicar minutos. Uma entrega ainda em rota continua consumindo tempo de entrega; os cards informam quantas permanecem abertas. Sem jornada registrada, permanecem somente os tempos de espera históricos explicitamente informados.

Para recuperar uma conclusão cuja notificação realtime não chegou, as consultas usadas pelos contadores do período atual atualizam ao abrir/retornar à tela e a cada 30 segundos em primeiro plano. Períodos passados não recebem esse polling. Uma jornada finalizada no histórico não é reaberta por um snapshot local ativo e desatualizado.

Uma entrega sem qualquer localização interrompe o encadeamento entre os registros vizinhos: não se inventa o trajeto direto sobre essa lacuna. O resumo de Entregas identifica estimativas parciais/aproximadas e mantém a soma dos quilômetros registrados separada. Registros históricos não são reescritos por essa validação.

Teste do Dashboard com conclusão sem notificação realtime (dados simulados, relógio controlado):

```sh
SMOKE_BASE_URL=http://127.0.0.1:3080 SMOKE_MODULES_ONLY=1 SMOKE_MODULE_NAMES=dashboard SMOKE_DASHBOARD_CARDS=1 SMOKE_OPERATION_REFRESH=1 python scripts/smoke-deliveries.py
```

### Falha na abertura inicial (SSR)

A mensagem antiga **This page didn't load** era produzida pelo fallback do servidor, antes de o aplicativo carregar. Não identifica por si só um erro de cache ou um módulo inexistente.

- Consultas SSR usam `gcTime: Infinity`, o padrão de servidor do TanStack Query: sem timers de sete dias retendo os caches de cada requisição. Os caches do navegador mantêm sete dias para uso offline; o cálculo de pontos encadeados herda essa política.
- A inicialização do handler compartilha uma única tentativa entre requisições simultâneas. Se essa tentativa falhar, uma requisição posterior pode tentar novamente; a rejeição não fica armazenada indefinidamente.
- Falhas fatais continuam retornando HTTP 500 com `Cache-Control: no-store`, agora com texto em português e referência `SSR-…`. A mesma referência aparece no cabeçalho `X-Error-Reference` e no log do servidor com método e caminho, sem parâmetros da URL. Os dados e rascunhos do dispositivo não são apagados.

Os testes simulam a falha e posterior recuperação da inicialização e verificam que 20 requisições SSR não criam timers longos de GC. Para investigar uma ocorrência de produção, correlacione a referência mostrada na tela com o log do servidor: a página genérica não basta para confirmar a causa de uma falha diária.

### Custos registrados no Dashboard e filtro inicial

O Dashboard abre por padrão na semana civil atual (segunda a domingo). O card **Custos registrados** soma pagamentos de abastecimentos, despesas e manutenções do período selecionado, sem substituir esses pagamentos pelas estimativas operacionais.

As três consultas de custos do card usam filtros de período no banco; despesas e manutenções usam limites de data civil, e abastecimentos mantêm os limites com horário. O histórico utilizado para calcular médias de combustível e reservas permanece separado. No período atual, os custos são conferidos ao abrir/retornar à tela e a cada 30 segundos com a aba visível. O botão **Atualizar custos registrados** permite solicitar nova leitura a qualquer momento. Erros de consulta são exibidos como indisponibilidade, sem transformar falhas em valor zero.

Teste com dados simulados: R$ 151,75 iniciais, alteração das três categorias sem evento realtime para R$ 211,75 e atualização manual de volta ao valor inicial:

```sh
SMOKE_BASE_URL=http://127.0.0.1:3100 SMOKE_MODULES_ONLY=1 SMOKE_MODULE_NAMES=dashboard SMOKE_DASHBOARD_CARDS=1 SMOKE_COST_REFRESH=1 python scripts/smoke-deliveries.py
```

### Consultas compartilhadas e organização dos módulos

A revisão mantém os escopos necessários a cada indicador: histórico para médias/reservas/exportações, custos do período para caixa e rotas sobrepostas para tempos de operação. O cache do React Query continua compartilhando chaves equivalentes.

- Leituras simultâneas de `active_work_journeys` usam uma única requisição por conta, compartilhada entre o rastreador e os indicadores. Cancelar um observador não cancela os demais. Comandos de jornada invalidam a leitura pendente antes/depois da gravação, e leituras concluídas não viram um cache adicional de snapshots.
- Os indicadores de operação compartilham um relógio e uma leitura do rascunho local por conta. As leituras visuais param na aba oculta e os listeners/timers são removidos quando o último consumidor sai.
- Financeiro reutiliza a consulta de entregas com sobreposição tanto nos totais quanto nos tempos e usa o mesmo resultado de jornadas no histórico. A referência passada ao painel de jornada é estável durante a digitação.
- Composição de receita recebe a consulta de bonificações da tela em Dashboard, Financeiro e Relatórios.
- A chave GPS normaliza listas vazias, ordenadas e sem duplicatas para impedir outra consulta quando a lista muda de `undefined` para `[]` ou apenas muda de ordem.

No layout, os sete módulos usam cards mais compactos e legíveis, navegação com áreas de toque e estados acessíveis, link para pular ao conteúdo e menu móvel com rolagem. Filtros de período permitem rolagem horizontal nas telas pequenas e exibem datas editáveis em uma seção expansível. Dashboard apresenta uma única vez o tempo fora das entregas, agrupa os demais tempos e mantém a composição da receita em detalhes. Manutenção usa resumo em duas colunas no celular; Scanner organiza envio e conferência em duas etapas.

Auditoria local em Chromium, com todas as chamadas externas interceptadas e dados simulados:

```sh
npm run build
PORT=3112 HOST=0.0.0.0 node .output/server/index.mjs
SMOKE_BASE_URL=http://127.0.0.1:3112 SMOKE_MODULES_ONLY=1 SMOKE_SYSTEM_REVIEW=1 python scripts/smoke-deliveries.py
```

O cenário abre separadamente Dashboard, Entregas, Financeiro, Manutenção, Metas, Scanner e Relatórios; verifica ausência de leituras iniciais idênticas (REST e RPCs de leitura listadas no script), o reaproveitamento da consulta de entregas do Financeiro, a apresentação única do tempo fora das entregas e o layout/menu em 320/768/1440 px. Atualizações periódicas, paginação, períodos distintos e ações de gravação mantêm suas próprias requisições. Os resultados descrevem esse cenário controlado, sem medir o tráfego de uma conta de produção.
