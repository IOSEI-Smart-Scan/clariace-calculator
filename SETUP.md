# Configuração inicial do ClariACE

## 1. URLs de autenticação

No painel do Supabase, abra **Authentication → URL Configuration** e configure:

- **Site URL:** `https://clariace-calculator.iosei.co/`
- **Redirect URLs adicionais:** `https://clariace-calculator.iosei.co/` e `http://localhost:8765/`

Isso permite que a confirmação de e-mail volte à página certa no ambiente publicado e no computador de desenvolvimento.
O botão **Esqueci minha senha** também redireciona para a página inicial do endereço atual; mantenha os dois endereços acima na lista de redirecionamentos permitidos.

## 2. Criar a primeira conta administradora global da plataforma

Essa função administra toda a plataforma ClariACE: instituições, operadores e relatórios. Ela não pertence a uma clínica. O formulário **Solicitar acesso** da calculadora atende técnicos e gestores da unidade.

1. No Supabase, abra **Authentication → Users → Add user → Send invitation** e convide o e-mail individual da pessoa administradora da plataforma. O convite permite confirmar o endereço e definir uma senha própria.
2. Depois que o usuário aparecer em **Authentication → Users**, abra o **SQL Editor** do projeto. Substitua `admin@empresa.com` pelo e-mail convidado e execute:

```sql
UPDATE public.profiles
SET role = 'admin', is_active = true, institution_id = NULL, requested_institution = NULL
WHERE email = lower('admin@empresa.com')
RETURNING user_id, email, role, is_active;
```

3. Confira se o retorno mostra `role = admin` e `is_active = true`. A conta fica com `institution_id = NULL`, portanto é administradora global. Saia e entre novamente na calculadora; ela terá acesso ao painel de gestão de todas as instituições.

Não há uma senha inicial no código ou no banco. A pessoa convidada define a própria senha ao aceitar o convite.

Execute essa promoção somente para uma conta individual controlada por uma pessoa autorizada a administrar a plataforma ClariACE. Para adicionar outro administrador global, envie um convite separado e repita o `UPDATE` com o e-mail dele. Não compartilhe contas ou senhas do Supabase, nem use a chave `service_role` no site.

Depois que existir um administrador global, use **Administradores da plataforma → Enviar convite**. A pessoa abre o link, informa o nome e define a senha. O acesso global é concedido após a conclusão do cadastro. Convites pendentes podem ser reenviados ou revogados. Contas já confirmadas exigem uma confirmação explícita de promoção no painel.

Em **Authentication → URL Configuration**, permita o redirecionamento de produção com o parâmetro `clari_admin_invite` na URL, por exemplo `https://clariace-calculator.iosei.co/?clari_admin_invite=*`. Em **Email Templates → Invite user**, use `{{ .ConfirmationURL }}` no link. O convite global expira em 24 horas. Configure SMTP próprio para produção.

## 3. Aprovar operadores

O operador solicita acesso com nome, instituição, e-mail e senha. Depois da confirmação do e-mail, a conta aparece no painel administrativo. O administrador escolhe a instituição e marca **Liberado**. O usuário poderá entrar após a aprovação.

### Consulta por unidade

Em **Gestores**, informe o e-mail e selecione a unidade para enviar o convite. O gestor abre o link recebido, informa o nome e define a senha. Para uma conta já confirmada, o acesso é vinculado à conta existente. O botão **Reenviar convite** fica disponível para contas pendentes, com intervalo mínimo de 60 segundos. A consulta permite baixar relatórios agregados da unidade, sem identificação de pacientes. Use **Revogar acesso** para retirar a consulta.

O envio usa a Edge Function `invite-manager`, que exige sessão de administrador global. Configure em **Authentication → URL Configuration** a URL `https://clariace-calculator.iosei.co/` entre os redirecionamentos permitidos. Em **Email Templates → Invite user**, mantenha um link com `{{ .ConfirmationURL }}`. Configure SMTP próprio para produção. A solicitação de envio não comprova a entrega na caixa de entrada.

### Relatórios e referências

**Uso por operador** soma eventos, inclusive repetições, nos últimos 7, 30 ou 60 dias. **Arquivo mensal** mantém somente totais após a expiração do detalhe. **Baixar Excel** consulta novamente o servidor e exporta todas as linhas do recorte. O registro de auditoria indica a solicitação de exportação, sem confirmar o salvamento do arquivo.

Em **Instituições → Protocolo anterior**, registre apenas referências validadas para contraste 370 e equivalentes nos dois modos de injetora. Use as chaves exatas dos exames e cadastre uma versão completa por equipamento e vigência. A data considera Brasília e pode retroagir até 59 dias. Confira a prévia e os limites. Não use regras que dependam de parâmetros ausentes. Uma nova vigência substitui a referência completa daquele equipamento. Para atualizar o protocolo clínico, use **Gerenciar protocolo → Adicionar versão**, revise as diferenças e ative o rascunho aprovado.

Em **Comparativo**, a referência aplicável é a última vigente no evento, com prioridade da faixa específica sobre a geral. Para cada par válido, a diferença é a referência menos o volume calculado. O percentual global divide a soma das diferenças pela soma das referências válidas. A economia é estimada. Ausências e revisões ficam fora do cálculo. Meses já arquivados sem coleta não têm comparação retroativa.

## 4. Banco de dados e regras

O schema, as políticas de acesso, as funções de cálculo e as regras clínicas são mantidos no projeto Supabase e geridos separadamente deste repositório público. As migrações SQL e os dados derivados das planilhas não são distribuídos aqui. Para criar ou alterar um ambiente, solicite o procedimento privado à equipe responsável pelo ClariACE; não copie as regras para o frontend nem execute SQL de outra instância sem revisão.

O frontend carrega os exames permitidos pela função autenticada `list_calculator_options()` e solicita os cálculos às funções do banco. O banco de produção já está configurado; estas instruções não recriam o schema.

## 5. Publicar

O artefato de GitHub Pages deve conter somente o frontend e seus assets; a Action publica `site/`. Em **Settings → Pages**, use **GitHub Actions** como fonte de publicação. Gere o artefato com `npm run build` antes de publicar alterações. A URL e a chave publishable presentes em `app.js` são destinadas ao navegador; nunca inclua uma chave `service_role` no site ou no repositório público.

**Atenção ao histórico:** este repositório já foi público e possui versões antigas de `data.js` e casos de auditoria. A remoção dos arquivos da versão atual não apaga cópias em commits anteriores, forks ou caches. A equipe ClariACE deve avaliar a limpeza do histórico ou a migração para um repositório novo/privado. Antes de mudar a visibilidade, confira o plano da organização: em organizações no GitHub Free, tornar o repositório privado despublica o GitHub Pages; e o site Pages pode continuar público mesmo que o repositório seja privado. Preserve e revise o DNS do domínio personalizado durante a migração.

