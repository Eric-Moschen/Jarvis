# Regras financeiras — Jarvis

## Contas e lançamentos

O Jarvis mantém duas finalidades distintas:

- **Lançamentos** compõem o extrato financeiro e são usados no saldo, nos relatórios, nos gráficos e no cálculo das faturas de cartão.
- **Contas** representam obrigações a pagar ou valores a receber e servem para acompanhar o que está pendente ou já foi liquidado.

Marcar uma conta como paga/recebida altera exclusivamente os campos `status` e `pago_em`. A operação não cria, altera nem remove lançamentos.

## Criar lançamento e incluir em Contas

No cadastro de um novo lançamento, a opção **Adicionar também à aba Contas** fica desmarcada por padrão.

Quando habilitada:

| Tipo de lançamento | Registro criado em Contas |
| --- | --- |
| Despesa | Conta a pagar |
| Receita | Conta a receber |

Descrição, valor, categoria e escopo são copiados do lançamento. O vencimento inicial utiliza a data informada no lançamento. Para lançamentos parcelados, cada parcela cria uma conta com sua própria data e valor, mantendo grupo e número de parcela.

A edição de um lançamento existente não cria uma conta automaticamente. O comportamento evita duplicidades e alterações implícitas em obrigações já acompanhadas pelo usuário.

## Consistência em falhas

A gravação de transação e conta usa operações separadas porque o cliente de dados atual não oferece uma transação SQL compartilhada entre essas chamadas. Se a criação da conta falhar após a transação ter sido salva, o frontend tenta remover a transação recém-criada ou o grupo de parcelas. Se a compensação também falhar, a interface apresenta uma mensagem explícita para conferência manual.

Para garantias atômicas estritas, a evolução futura recomendada é uma operação no backend que grave ambos os registros na mesma transação PostgreSQL.

## Faturas no painel

O indicador **Faturas dos cartões** soma o valor das faturas abertas dos cartões incluídos no escopo ativo. O cálculo reutiliza o ciclo de fechamento e vencimento de cada cartão e considera apenas despesas vinculadas ao cartão dentro do ciclo atual.


## Competência do salário e fechamento mensal

O lançamento do salário permanece no extrato com a data real do recebimento. Se a descrição começar com **Salário** (por exemplo, `SalárioJaneiro` em 05/01/2027), o painel atribui esse valor ao mês imediatamente anterior (dezembro de 2026). Esse lançamento não altera o status, vencimento ou data de pagamento de nenhuma conta.

O painel permite selecionar o mês de referência. Para esse mês, o resultado gerencial é calculado como:

`receitas não salariais do mês + salário recebido no mês seguinte - despesas sem cartão do mês - compras no cartão dentro do período de vencimento da competência selecionada`.

As compras no cartão são agrupadas pelo período entre vencimentos da competência selecionada e não são somadas novamente como despesas diretas. O cálculo é apenas gerencial; não cria quitações, contas ou lançamentos adicionais. A identificação do salário depende da descrição iniciar com "Salário".

## Faturas mensais por vencimento

A competência escolhida na tela Cartões identifica o mês em que a fatura vence. O período da fatura começa no dia seguinte ao vencimento do mês anterior e termina no dia de vencimento da competência selecionada. Quando o dia não existe em determinado mês (por exemplo, dia 31 em fevereiro), utiliza-se o último dia daquele mês. O total considera somente despesas vinculadas ao cartão dentro desse intervalo, inclusive os limites das datas inicial e final.

O indicador de fatura aberta continua mostrando o ciclo operacional atual do cartão; o seletor de histórico permite consultar competências anteriores e futuras separadamente.

## Salário recebido no mês seguinte

Para o cálculo gerencial, uma receita cuja descrição começa com "Salário" e cuja data de recebimento está no mês seguinte é atribuída ao mês anterior. Assim, salário recebido em fevereiro compõe o resumo de janeiro. Isso não altera a data real do lançamento e não marca contas automaticamente como pagas: a liquidação de cada obrigação continua sendo uma ação explícita do usuário.
