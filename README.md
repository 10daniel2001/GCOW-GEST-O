# GCOW — aplicativo desktop para açougues

Aplicativo para Windows e Linux, executado em uma janela própria. A interface e o runtime Electron são empacotados juntos: não é necessário abrir um navegador nem iniciar um servidor local.

## Executar em desenvolvimento

Instale Node.js 22.12 ou mais recente e npm 10.9 ou mais recente. Na pasta do projeto:

```bash
npm install
npm start
```

## Gerar os instaladores

Execute o comando correspondente no sistema de destino:

```bash
npm run dist:linux
npm run dist:windows
npm run dist:windows:portable
```

Os artefatos são criados em `release/`: AppImage para Linux, instalador NSIS e versão portátil `.exe` para Windows. Para distribuir sem exigir instalação, envie o executável portátil gerado por `npm run dist:windows:portable`; o usuário final só precisa baixá-lo e abri-lo, sem instalar Node.js/npm ou dependências. A geração do executável pelo desenvolvedor ainda requer Node.js/npm no ambiente de build. A distribuição assinada pode exigir um certificado de código da plataforma.

Após cada push para `main`, o GitHub Actions compila o executável Windows e o publica como artefato baixável por 30 dias. Para obtê-lo, abra a aba **Actions**, selecione **Build Windows portable**, abra a execução mais recente concluída com sucesso e baixe **GCOW-Windows-portable**. O ZIP contém o `.exe`; não é necessário instalar Node.js/npm no computador de destino.

## Recursos

- Acesso local com uma única conta de administrador, criada na primeira abertura com CPF válido e senha numérica de 8 dígitos. O CPF e a senha são armazenados apenas como hashes com salt; as credenciais não são enviadas pela internet. Fechar o aplicativo encerra a sessão.
- Registro de recebimentos de bovinos abatidos por data, fornecedor e lote. Cada animal tem quatro pesagens e seu próprio preço por arroba; o app soma os quartos e calcula o custo como peso total da carcaça ÷ 15 kg × preço da arroba. O relatório lista a data, os pesos e o custo por animal.
- Venda por corte com cálculo em tempo real de peso × preço por kg, validação do estoque e baixa automática.
- Controle de estoque e movimentações, cadastro de preços por corte e histórico completo de vendas. É possível excluir vendas incorretas (com estorno do peso no estoque), recebimentos, cortes, movimentações associadas, dados manuais e cotações.
- Consulta do efetivo bovino anual por região pela API SIDRA/IBGE (Pesquisa da Pecuária Municipal, tabela 3939), com ano e fonte visíveis. Os dados ficam salvos localmente para uso offline.
- Consulta separada de abates bovinos trimestrais e peso das carcaças pela Pesquisa Trimestral do Abate (SIDRA tabela 1092). As somas regionais mostram a cobertura de UFs; valores não publicados não são tratados como zero. Abates não representam o tamanho do rebanho vivo.
- Relatório completo e relatório específico de estatísticas pecuárias, ambos com opção de imprimir ou salvar como PDF.
- No relatório de estatísticas pecuárias, é possível incluir ou ocultar os dados trimestrais de abate e acrescentar uma observação opcional à impressão.
- Dados operacionais em arquivo local no perfil do aplicativo; não são enviados ao IBGE.

## Limites e fontes

- O efetivo do IBGE é uma estatística anual publicada com defasagem, não uma contagem em tempo real.
- Fontes oficiais: [IBGE/SIDRA — Pesquisa da Pecuária Municipal, tabela 3939](https://sidra.ibge.gov.br/tabela/3939) e [Pesquisa Trimestral do Abate de Animais, tabela 1092](https://sidra.ibge.gov.br/tabela/1092). A série de abates tem frequência trimestral e é atualizada conforme a divulgação do IBGE.
- A cotação da arroba ainda requer uma fonte de dados autorizada para uso comercial. Até definir essa fonte, o preço é registrado manualmente; os dados CEPEA estão sujeitos a licença de uso.
- O peso é digitado manualmente nesta versão. A integração automática com balança requer fabricante, modelo, interface e protocolo.
- Os pesos de carcaças recebidas ficam no histórico de recebimento e não são convertidos automaticamente em estoque de cortes: essa conversão depende do processo de desossa e rendimento do açougue.
- **Gerar relatório PDF** abre a prévia; escolha **Imprimir / salvar PDF** e, na janela de impressão, **Salvar como PDF**.

## Conta e arquivos locais

No primeiro uso, crie a conta de administrador com CPF e senha de 8 dígitos. O CPF e a senha ficam em `brasa-auth.json` como hashes com salt, na pasta de dados legada mantida para preservar compatibilidade (`%APPDATA%\Brasa` no Windows e `~/.config/Brasa` no Linux). Para redefinir a conta localmente, feche o GCOW e remova somente esse arquivo; na próxima abertura será possível criar uma nova conta. O arquivo `brasa-data.json`, que contém o estoque e o histórico, deve ser preservado.

A autenticação bloqueia o acesso pela interface do aplicativo, mas os arquivos de dados locais não são criptografados. Proteja o acesso ao computador e faça cópias de segurança da pasta de dados.
