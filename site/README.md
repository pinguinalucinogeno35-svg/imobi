# Torre Negócios Imobiliários — site e administração

Esta versão adiciona cadastro e gestão de imóveis ao site. Mantém a logo PNG fornecida, as fotos reais da loja, Open Sans e a paleta original: vermelho `#e61919`, títulos `#0a1420`, branco e cinzas. A navegação e os botões mantêm o acabamento de vidro.

## Como revisar

**Mais simples:** extraia o ZIP inteiro e abra **ABRIR-ADMIN.html** com dois cliques. Para o site, abra **ABRIR-SITE.html**. Não mova o HTML para fora da pasta extraída. Abrir diretamente `public/admin/index.html` também inicia a demonstração quando usado como arquivo local.

O pacote já inclui os scripts prontos para o navegador; CSS, logo e fotos usam caminhos relativos à pasta. A prévia por arquivo não depende de um servidor nem busca o catálogo pela rede. A fonte Open Sans usa Google Fonts quando há conexão.

Para manter a prévia e o catálogo na mesma origem e ter armazenamento mais previsível, você também pode executar:

```bash
python -m http.server 8000 --directory public
```

Abra `http://localhost:8000/admin/index.html?demo=1`. O catálogo correspondente está em `http://localhost:8000/index.html?demo=1`.

A demonstração salva em IndexedDB, somente neste navegador e nesta origem. Permite cadastrar, editar, enviar fotos, definir capa, salvar rascunhos e testar divulgação/arquivamento. Ela NÃO atualiza o site real, não sincroniza entre pessoas e não deve receber dados confidenciais. Se o navegador bloquear o armazenamento local, o painel informa que as alterações são temporárias e serão perdidas ao fechar ou recarregar a página.

## Uso real pela equipe

O backend usa Sites/Cloudflare, D1 para os cadastros e R2 para as imagens. Esta entrega está salva para revisão e ainda não foi publicada. Para ativar:

1. Defina os e-mails autorizados. A entrada usa **Entrar com ChatGPT**, com a conta correspondente ao e-mail autorizado.
2. Configure a variável de ambiente de execução `TORRE_ADMIN_EMAILS` com esses e-mails separados por vírgula. Não coloque essa configuração no JavaScript público. Sem a lista, o backend bloqueia alterações.
3. Publique a versão aprovada com os vínculos `DB` e `BUCKET` da configuração `.openai/hosting.json` e a migração em `drizzle/`. A implantação deve aplicar a migração antes de receber cadastros.
4. Confira o login autorizado, salve um rascunho, envie uma foto e verifique o catálogo após uma publicação autorizada. Confirme que contas não autorizadas não acessam dados internos.

O painel fica em `/admin/` ou `/admin/index.html`. O site público continua aberto. O servidor confia nos cabeçalhos de identidade injetados pela plataforma Sites. Em outro provedor, substitua essa autenticação por uma sessão verificada no servidor; nunca exponha este backend em um host que aceite esses cabeçalhos diretamente do visitante.

## Publicação na Cloudflare (Workers + D1)

```bash
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npm run deploy:cloudflare
```

O script `scripts/cloudflare-deploy.mjs` faz o build, cria o banco D1 `torre-site-db` se não existir, aplica as migrações de `drizzle/` e publica o Worker `torre-site`. O token da Cloudflare precisa das permissões **Workers Scripts: Edit** e **D1: Edit** na conta.

- Cadastre também `ARBO_LEADS_TOKEN` como **Secret** para o formulário de interesse enviar os contatos ao CRM (`lib/arbo-leads.ts`). O site só repassa o contato; nada é gravado no banco.
- Depois da primeira publicação, cadastre `ARBO_API_TOKEN` como **Secret** do Worker (painel da Cloudflare → Workers → torre-site → Settings → Variables and Secrets). As publicações seguintes preservam esse segredo.
- Um gatilho agendado (cron) sincroniza os imóveis da Arbo a cada 30 minutos.
- O painel `/admin` fica **bloqueado** nesta hospedagem: o Worker descarta os cabeçalhos `oai-*`, que fora da plataforma Sites poderiam ser forjados por qualquer visitante. Para reativá-lo é preciso um login próprio (por exemplo, Cloudflare Access). O armazenamento de fotos (R2) não é configurado.

## Funcionalidades

- Lista com busca por código, título e bairro; filtros por finalidade e situação.
- Cinco etapas: identificação, localização, valores, características, fotos e anúncio.
- Venda, locação ou ambas; valores sob consulta; condomínio, IPTU com periodicidade e despesas adicionais.
- Áreas, cômodos, vagas e características do imóvel/condomínio; financiamento, permuta e mobília quando confirmados.
- Até 24 fotos JPG, PNG ou WebP; ordem, capa e legendas. O navegador reduz para até 2.000 px e envia WebP. Entrada até 10 MB por foto; servidor até 5 MB após processamento.
- Links HTTPS de vídeo/tour, descrição e prévia do anúncio.
- Rascunho, Publicado, Pausado, Reservado, Vendido, Alugado e Arquivado. Somente Publicado aparece no catálogo. Arquivar preserva o registro e permite reativá-lo.
- Nome/contato do proprietário, responsável e observações internas separados do anúncio público. Rua e número só aparecem se a equipe habilitar sua divulgação.
- Validação no cliente e servidor, controle de alterações simultâneas por revisão, verificação da origem nas gravações e registro de alterações no banco.

Os dados do formulário não são salvos automaticamente. Use **Salvar rascunho** ou **Salvar alterações**. A interface avisa ao sair com mudanças pendentes. Fotos enviadas e depois removidas do anúncio não são apagadas fisicamente do R2; a rotina de retenção depende de definição da equipe.

## Catálogo e integrações

Preservados os 7 imóveis da seleção existente (4 venda e 3 locação), importados do site anterior. São uma fotografia do catálogo, não uma garantia de disponibilidade atual. A equipe deve revisar os anúncios antes da ativação; seus valores não foram atualizados automaticamente nesta etapa.

As alterações no D1 têm prioridade sobre essa base. Pausar ou arquivar um imóvel original o retira da consulta pública sem restaurá-lo a cada recarga.

### Imóveis do CRM (Arbo / Superlógica Imobi)

O catálogo lê os imóveis da **API Imóveis** da Arbo ([documentação](https://documenter.getpostman.com/view/17050484/UVBzpAZ8)). A integração é somente leitura e fica em `lib/arbo.ts`.

| Variável de ambiente (servidor) | Função |
| --- | --- |
| `ARBO_API_TOKEN` | Token da integração "API Imóveis" criada no CRM em Integrações. Configure como segredo; nunca no JavaScript público. Sem ele, o site segue com a base inicial e o painel. |
| `ARBO_LEADS_TOKEN` | Token de uma integração do tipo **Zapier** criada no CRM (Preferências → Integrações). Com ele, o formulário de interesse da ficha do imóvel cria o lead no CRM ([documentação](https://imobiliarias.superlogica.com/hc/pt-br/articles/41461644285335)). Configure como segredo. Sem ele, o formulário oferece o envio pelo WhatsApp. |
| `ARBO_CACHE_MINUTES` | Opcional. Intervalo de atualização do catálogo (padrão 30 minutos). |
| `ARBO_API_URL` | Opcional. Endereço da API (padrão `https://app-integracao.arboimoveis.com/api`). |

- Só entram imóveis **ativos e publicados** no CRM, de venda, locação ou ambos (a Torre tinha 1.080 em dez/2026).
- Uma cópia fica na tabela `arbo_properties` (migração `drizzle/0001_*.sql`). `GET /api/catalog` devolve a lista resumida (capa, título, valores e números); `GET /api/catalog/<código>` devolve a ficha completa, buscada só quando o visitante abre o imóvel. O site mostra 24 por vez, com "Ver mais imóveis".
- A cópia vale 30 minutos. Depois disso o visitante continua recebendo a cópia existente na hora, e a atualização roda em segundo plano (22 páginas da Arbo, 6 por vez). Se a Arbo estiver fora do ar, o site segue com a última cópia boa. Só a primeira carga, com o banco vazio, espera a Arbo; prefira dispará-la pelo `sync` abaixo logo após publicar.
- Rua, número, CEP, coordenadas, corretor e proprietário **não** são enviados ao site. As fotos são carregadas direto do endereço da Arbo, na versão com marca d'água quando existe.
- Empreendimentos e lançamentos sem valor de venda usam o menor preço da faixa, exibido como "A partir de".
- Um cadastro do painel com o mesmo código do CRM tem prioridade: publicado substitui o da Arbo; pausado, reservado ou arquivado o oculta.
- `POST /api/admin/arbo/sync` (equipe autorizada) força a atualização na hora; `GET /api/admin/arbo` mostra o total e o horário da última sincronização.
- A Arbo não informa a periodicidade do IPTU, então o valor aparece sem "/mês" ou "/ano".

Instagram: `https://www.instagram.com/torrenegociosimobiliarios/`. WhatsApp e agendamentos abrem uma conversa; o site não confirma visitas automaticamente. O mapa da loja usa pesquisa pelo nome comercial, pois o endereço preciso ainda precisa ser confirmado.

## Estrutura do código

| Caminho | Função |
| --- | --- |
| `public/` | Site, catálogo inicial, fotos, logo e frontend do painel |
| `public/admin/model.js` | Campos, validações e seleção dos dados públicos |
| `public/admin/store.js` | API e demonstração separada |
| `public/admin/runtime.js` | Caminhos portáteis para arquivos, imagens e API |
| `scripts/build-frontends.mjs` | Gera os scripts de navegador sem exigir módulos por HTTP |
| `lib/admin-api.ts` | Autorização, cadastro, catálogo público e imagens |
| `lib/arbo.ts` | Leitura dos imóveis do CRM Arbo, conversão e cópia local |
| `lib/property-seed.json` | Base inicial dos 7 imóveis no backend |
| `app/api/[...path]/route.ts` | Rota do backend |
| `db/schema.ts` e `drizzle/` | Esquema e migração do banco |
| `tests/admin.test.mjs` | Testes de acesso, cadastro e exposição de dados |
| `tests/arbo.test.mjs` | Testes da integração com a Arbo (API simulada) |
| `docs/CADASTRO_IMOVEIS.md` | Pesquisa e orientação de preenchimento |

## Desenvolvimento e validação

Requer Node.js 22.13+ (testado com Node 24). Usa o starter Vinext do Sites; os scripts de infraestrutura fazem parte da entrega.

```bash
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_red_captain_america.sql
npm run dev
```

Aplique esse SQL uma única vez em um banco local vazio. No ambiente de prévia gerenciada, use o processo de prévia do Sites. Para gerar migrações futuras após alterar o esquema, use `npm run db:generate`.

```bash
node --test tests/*.test.mjs
```

Verificações: build de produção; 12 testes de API/modelo; revisão visual desktop e em largura móvel de 375 px; cadastro em demonstração, envio de foto, persistência após recarga, divulgação e arquivamento. O catálogo do backend local apresentou os imóveis originais e o acesso real permaneceu bloqueado sem configuração. Nenhum anúncio de teste foi inserido no catálogo real.

O ZIP contém código-fonte, assets e migração, sem dependências instaladas, credenciais, banco local ou arquivos de teste do navegador. `dist/` é gerada por `npm run build` e não deve ser editada.

Após editar `public/app.js` ou arquivos JavaScript de `public/admin/`, execute `node scripts/build-frontends.mjs` para atualizar `app.bundle.js` e `admin.bundle.js`. O processo de desenvolvimento e o build também executam essa etapa automaticamente ao iniciar.

Correção da abertura local: 17 testes passaram, incluindo caminhos em subpastas, execução por arquivo sem chamadas à rede, armazenamento bloqueado e proteção das APIs. O painel e o catálogo foram revisados visualmente por HTTP; o navegador de teste não permite abrir URLs `file://`, portanto essa abertura foi verificada pelos testes automatizados, não por inspeção visual direta.
