---
id: '0001'
title: Emprestar exemplares a sócios
status: proposed
origin: proposal-first
delta:
  added:
    - 'entity:Exemplar'
    - 'method:Exemplar.podeSair'
    - 'invariant:Exemplar/saida-permitida'
    - 'port:ExemplarRepository'
    - 'entity:Socio'
    - 'method:Socio.impedidoEm'
    - 'invariant:Socio/impedimento'
    - 'port:SocioRepository'
    - 'entity:Emprestimo'
    - 'invariant:Emprestimo/guarda-ids'
    - 'method:Exemplar.criar'
    - 'method:Socio.criar'
    - 'method:Emprestimo.criar'
    - 'port:EmprestimoRepository'
    - 'usecase:emprestar_no_balcao'
    - 'invariant:emprestar_no_balcao/socio-impedido'
    - 'invariant:emprestar_no_balcao/exemplar-retido'
    - 'invariant:emprestar_no_balcao/limite-de-abertos'
    - 'invariant:emprestar_no_balcao/exemplar-livre'
    - 'usecase:emprestar_para_entrega'
    - 'invariant:emprestar_para_entrega/socio-impedido'
    - 'invariant:emprestar_para_entrega/exemplar-retido'
    - 'invariant:emprestar_para_entrega/limite-de-abertos'
    - 'invariant:emprestar_para_entrega/exemplar-livre'
  modified: []
  removed: []
acceptance:
  - id: cadastro-de-exemplar
    covers: ['method:Exemplar.criar']
    given: um id e as duas marcas do exemplar
    when: criar o exemplar
    then: o exemplar guarda o id e as marcas informadas
  - id: saida-do-exemplar
    covers: ['invariant:Exemplar/saida-permitida']
    given: um exemplar de consulta, um em restauro e um sem nenhuma das duas marcas
    when: perguntar se pode sair
    then: os dois primeiros não saem e o terceiro sai
  - id: cadastro-de-socio
    covers: ['method:Socio.criar']
    given: um id, a marca de suspensão e a validade do cadastro
    when: criar o sócio
    then: o sócio guarda o id, a marca e a validade informadas
  - id: impedimento-do-socio
    covers: ['invariant:Socio/impedimento']
    given: um sócio suspenso, um com cadastro vencido e um no último dia de validade
    when: perguntar se está impedido no dia
    then: os dois primeiros estão impedidos e o terceiro não
  - id: emprestimo-guarda-ids
    covers: ['invariant:Emprestimo/guarda-ids']
    given: os ids do sócio e do exemplar e um canal
    when: criar o empréstimo
    then: expõe socioId, exemplarId e canal
  - id: balcao-empresta
    covers: ['usecase:emprestar_no_balcao']
    given: um sócio e um exemplar sem nenhuma restrição e menos de 3 empréstimos abertos
    when: executar emprestar_no_balcao
    then: salva um único empréstimo com os ids e o canal balcao e devolve o id dele; ausentes falham com SOCIO_NAO_ENCONTRADO ou EXEMPLAR_NAO_ENCONTRADO
  - id: balcao-socio-impedido
    covers: ['invariant:emprestar_no_balcao/socio-impedido']
    given: um sócio impedido no dia, segundo `socios`
    when: executar emprestar_no_balcao
    then: falha com SOCIO_IMPEDIDO e não salva
  - id: balcao-exemplar-retido
    covers: ['invariant:emprestar_no_balcao/exemplar-retido']
    given: um exemplar que não pode sair, segundo `acervo`
    when: executar emprestar_no_balcao
    then: falha com EXEMPLAR_NAO_LIBERADO e não salva
  - id: balcao-limite
    covers: ['invariant:emprestar_no_balcao/limite-de-abertos']
    given: um sócio com 3 empréstimos abertos
    when: executar emprestar_no_balcao
    then: falha com LIMITE_DE_EMPRESTIMOS e não salva; com 2, empresta
  - id: balcao-exemplar-ocupado
    covers: ['invariant:emprestar_no_balcao/exemplar-livre']
    given: um exemplar com empréstimo aberto
    when: executar emprestar_no_balcao
    then: falha com EXEMPLAR_JA_EMPRESTADO e não salva
  - id: entrega-empresta
    covers: ['usecase:emprestar_para_entrega']
    given: um sócio e um exemplar sem nenhuma restrição e menos de 3 empréstimos abertos
    when: executar emprestar_para_entrega
    then: salva um único empréstimo com os ids e o canal entrega e devolve o id dele; ausentes falham com SOCIO_NAO_ENCONTRADO ou EXEMPLAR_NAO_ENCONTRADO
  - id: entrega-socio-impedido
    covers: ['invariant:emprestar_para_entrega/socio-impedido']
    given: um sócio impedido no dia, segundo `socios`
    when: executar emprestar_para_entrega
    then: falha com SOCIO_IMPEDIDO e não salva
  - id: entrega-exemplar-retido
    covers: ['invariant:emprestar_para_entrega/exemplar-retido']
    given: um exemplar que não pode sair, segundo `acervo`
    when: executar emprestar_para_entrega
    then: falha com EXEMPLAR_NAO_LIBERADO e não salva
  - id: entrega-limite
    covers: ['invariant:emprestar_para_entrega/limite-de-abertos']
    given: um sócio com 3 empréstimos abertos
    when: executar emprestar_para_entrega
    then: falha com LIMITE_DE_EMPRESTIMOS e não salva; com 2, empresta
  - id: entrega-exemplar-ocupado
    covers: ['invariant:emprestar_para_entrega/exemplar-livre']
    given: um exemplar com empréstimo aberto
    when: executar emprestar_para_entrega
    then: falha com EXEMPLAR_JA_EMPRESTADO e não salva
---

## Motivo

Exercitar o framework com três contextos (`acervo`, `socios` e `emprestimos`) em que um caso de uso depende de regras que pertencem a outro contexto. Cada definição fica só no contexto que é dono dela.
