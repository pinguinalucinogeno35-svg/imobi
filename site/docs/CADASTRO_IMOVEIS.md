# Cadastro de imóveis — pesquisa e guia da equipe

## Referência analisada

Foram examinados anúncios e listagens públicas da Imobiliária São Paulo. A análise abrange o que aparece ao visitante; não presume como funciona seu painel interno.

- [Apartamento — código 20420](https://imobsaopaulo.com.br/imovel/venda/apartamentos/araraquara/vila-harmonia-seiva-vl-harmonia/20420): identificação, galeria, áreas, quartos, suítes, banheiros, vagas, características, preço, condomínio e financiamento.
- [Casa — código 14391](https://imobsaopaulo.com.br/imovel/venda-e-locacao/casas/araraquara/jardim-do-carmo/14391): venda e locação, situação, áreas, frente/fundo, cômodos, características, IPTU e encargos.
- [Compra](https://imobsaopaulo.com.br/comprar/todos) e [locação](https://imobsaopaulo.com.br/alugar/todos): código, tipologia, localização, valores e atributos para comparação.

Esses padrões orientaram os campos. Controle de acesso, dados internos, rascunhos e revisão foram definidos para a Torre, sem atribuí-los ao painel da referência.

## Informações a reunir

| Grupo | Informações | Aplicação |
| --- | --- | --- |
| Identificação | Código, título, tipo, subtipo, finalidade, situação | Código único; venda, locação ou ambas; status separado da finalidade |
| Localização | Cidade, UF, bairro, condomínio, CEP, rua, número, complemento | Cidade/bairro públicos; endereço completo só se autorizado |
| Valores | Venda, aluguel, condomínio mensal, IPTU e período, outras despesas mensais | Valores separados; opção sob consulta; IPTU anual/mensal/isento/sob consulta |
| Dimensões | Área principal e sua natureza, total, construída, frente e fundo | m² ou metros; dados desconhecidos não viram zero |
| Cômodos | Quartos, suítes, banheiros, vagas, vagas cobertas, andar | Números consistentes; suítes não superam quartos |
| Características | Itens do imóvel e condomínio | Selecionar somente o que foi verificado |
| Condições | Mobília, financiamento, permuta | Sim, não ou não informado; confirmar com a equipe |
| Divulgação | Descrição, fotos, capa, legendas, vídeo, tour | Prévia e fotos reordenáveis |
| Gestão interna | Responsável, proprietário, contato, observações | Restritos à equipe; não enviados no catálogo público |

## Mínimo para salvar e divulgar

**Rascunho:** título, código válido e finalidade. Permite completar o restante depois. Campos numéricos preenchidos continuam sujeitos à validação.

**Publicação:** além do rascunho, tipo, cidade, bairro, UF, área principal positiva, descrição com pelo menos 40 caracteres e uma foto. Para cada finalidade, preço positivo ou sob consulta. IPTU anual/mensal exige valor; endereço público exige rua e número.

Essas regras são critérios de qualidade desta implementação, não uma declaração de requisitos legais. Se um dado não estiver confirmado, deixe vazio, marque sob consulta/não informado quando disponível ou mantenha o rascunho. Não coloque “[A CONFIRMAR]” em um anúncio divulgado.

## Fluxo da equipe

1. Reúna dados confirmados e imagens autorizadas.
2. Crie o rascunho com título objetivo e código único.
3. Preencha as cinco etapas; confira áreas, valores e encargos.
4. Escolha a capa e organize a sequência dos ambientes.
5. Abra a prévia; confirme informações e autorização de divulgação.
6. Salve e divulgue. Confira o resultado no catálogo.
7. Atualize a situação quando houver reserva, venda, locação ou pausa.

## Fotos e texto

Use fotos reais e autorizadas, com boa luz e enquadramento. Mostre ambientes, fachada, áreas comuns e planta se disponíveis. Evite documentos, senhas e objetos que revelem dados dos moradores. A legenda identifica o ambiente sem prometer algo que a foto não comprova.

Descreva benefícios verificáveis. Não invente vista, proximidade da praia, distância, tamanho, valorização, rentabilidade, exclusividade, disponibilidade ou financiamento. Confirme essas informações com o responsável.

## Situações e visibilidade

| Situação | Visível no catálogo? | Uso |
| --- | --- | --- |
| Rascunho | Não | Em preparo |
| Publicado | Sim | Revisado para divulgação |
| Pausado | Não | Divulgação interrompida |
| Reservado | Não | Negociação em andamento |
| Vendido | Não | Venda concluída |
| Alugado | Não | Locação concluída |
| Arquivado | Não | Guardar o cadastro |

Não há exclusão definitiva no painel. A equipe pode editar e recuperar cadastros arquivados. A integração com a Arbo não está ativa; mudanças feitas lá não são copiadas automaticamente.
