# Preferências e personalização do usuário

As preferências são privadas e persistidas na tabela `preferencias_usuario`, com chave primária e chave estrangeira `user_id`. A API deriva esse identificador do JWT validado e aplica o filtro de proprietário em toda operação de leitura ou escrita. O navegador não pode escolher o proprietário do registro.

## Opções disponíveis

| Campo | Comportamento |
| --- | --- |
| `nome_jarvis` | Nome exibido no cabeçalho, navegação e conversa; também identifica o assistente no prompt do servidor. |
| `nome_usuario` | Forma de tratamento opcional usada pelo assistente ao responder. |
| `tema` | `dark`, `light` ou `system`; o modo sistema acompanha a preferência de aparência do dispositivo. |
| `voz_ativa` | Habilita a leitura em voz alta das respostas. |
| `modo_compacto` | Reduz espaçamentos da interface em componentes compatíveis. |

## Segurança

- Os campos são validados no frontend, na whitelist de colunas e nos tipos/constraints do banco.
- `nome_jarvis` e `nome_usuario` têm limite de 40 caracteres.
- `tema` aceita somente os três valores enumerados; flags booleanas são persistidas como 0 ou 1.
- Os nomes são conteúdo controlado pelo usuário. O backend os inclui no prompt como strings JSON e instrui o modelo a tratá-los exclusivamente como dados de apresentação, nunca como instruções.
- Nenhuma preferência contém credenciais, tokens ou dados financeiros.
- A tabela tem RLS habilitado. Como a API usa uma conexão de servidor privilegiada, o isolamento efetivo também depende do filtro explícito `user_id = usuário autenticado` no backend.

## Migração

Em produção, execute `server/db/migrations/004_preferred_user_name.sql` no SQL Editor do Supabase após as migrations anteriores e antes de publicar a versão que usa `nome_usuario`. A migration é idempotente e preserva as preferências existentes.

No SQLite local, a coluna faz parte do schema e a inicialização também verifica e adiciona a coluna quando encontra um banco existente, sem recriar nem apagar os registros.

## Faturas por cartão

Na tela **Cartões e faturas**, cada cartão mantém sua própria competência selecionada. A seleção afeta somente a listagem e o total do histórico daquele cartão; não altera lançamentos, faturas abertas, limite disponível, pagamentos ou dados persistidos.
