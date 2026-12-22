# Campanha cycle-23-bundle

Índice SHA-256: 4b205dd8a5a18e07083752f6d3501f7e93399a5733d42c51319160fb493d9abf.

Comparação descritiva. Denominadores da configuração incluem todas as posições planejadas. Grupos incluem somente runs executados: a proveniência de posições não executadas permanece desconhecida.
A tabela por configuração é um inventário de resultados e cobertura. Comparações com os mesmos inputs e proveniência usam os grupos abaixo; divergências permanecem separadas.

| Configuração | Runs executados/planejados | Acurácia | Cobertura planejada | Itens inicial/final/planejados | Certificações | Correções |
| --- | --- | --- | --- | --- | --- | --- |
| b0-haiku-bundle | 2/2 | 0/0 | 0/0 | 0/0/8 | 0/2 | 2 |
| p0-haiku-python-neutral | 2/2 | 0/0 | 0/0 | 8/8/8 | 0/2 | 0 |

Falhas b0-haiku-bundle: protocolo 0, comportamento 4, infraestrutura 0, timeouts 0; orçamento esgotado em 0 run(s).
Uso b0-haiku-bundle: {"inputTokens":{"status":"available","value":970145,"source":"evidence_usage_sum"},"cachedInputTokens":{"status":"available","value":875862,"source":"evidence_usage_sum"},"outputTokens":{"status":"available","value":25701,"source":"evidence_usage_sum"},"cost":{"status":"unavailable","reason":"incomplete_or_incompatible_costs"}}.

Falhas p0-haiku-python-neutral: protocolo 0, comportamento 0, infraestrutura 0, timeouts 0; orçamento esgotado em 0 run(s).
Uso p0-haiku-python-neutral: {"inputTokens":{"status":"available","value":525217,"source":"evidence_usage_sum"},"cachedInputTokens":{"status":"available","value":422106,"source":"evidence_usage_sum"},"outputTokens":{"status":"available","value":16002,"source":"evidence_usage_sum"},"cost":{"status":"unavailable","reason":"incomplete_or_incompatible_costs"}}.

Grupos por fonte/runner, configuração, adapter, ambiente, dataset/contexto, contratos e modelo/revisão observados:

- 6c40e10e757f950f2524bd7afa143d53fecfcdd7f29bda4c6abf22236183ddf0: p0-r1, p0-r2; fonte 72234f9266cff1d0c3ff076961538dfc107d89c5; runner 947974a62c4b60eef9fdcf6dd9e2e0ce6efc4805; observados [{"model":{"status":"available","value":"claude-haiku-5-5"},"revision":{"reason":"not_reported","status":"unavailable"}}]; certificações 0/2.
  Acurácia 0/0; cobertura 0/0; itens inicial/final 8/8 de 8; correções 0; protocolo 0, comportamento 0, infraestrutura 0, timeouts 0, orçamento 0 run(s).
  Baselines brutos por run (não definem equivalência): [{"run":"p0-r1","baselineHash":"ffe4dfd7c81dba4fe269babc8f0bb01e371d50fd74f13fcbb4b6611097e548d2","attempts":[{"item":"entity:Task","number":1,"hash":"b81f7ca2d4e7e6ed07811b1fc22d346bc60076e43613942849258e4d3a80dc3c"},{"item":"method:Task.complete","number":1,"hash":"3f67bb5c8a59d86ecaff92ccbf1bceca8fec8f228f60fcd710565f416aa89b91"},{"item":"usecase:create_task","number":1,"hash":"d81793ee236c0b61bee2237011e2f8f5d6ae263f3b55fec68e15e8fc499e0f8c"},{"item":"usecase:complete_task","number":1,"hash":"f6f86f2b7fb0fd813d938e7b166b7b0fc7321eb36995fd3d0afca8bff8d81485"}]},{"run":"p0-r2","baselineHash":"bd7187efb0f275beeaf7ec4742d3541fd303ae375540c390205b5d773f0a6ce6","attempts":[{"item":"entity:Task","number":1,"hash":"b81f7ca2d4e7e6ed07811b1fc22d346bc60076e43613942849258e4d3a80dc3c"},{"item":"method:Task.complete","number":1,"hash":"bb1482da84b6a248f34e7cb089c4361b5a804136d7534cbd910b7ca9ec48f045"},{"item":"usecase:create_task","number":1,"hash":"300a6511b2f4cc999b2c79f2ce0451dd16037fed4d2231126641dc0c2ee73966"},{"item":"usecase:complete_task","number":1,"hash":"b22f2f9ff2e173fbca775ff706782a7e6535a5901c49cee0308e6fb4d2116227"}]}].
- de18bdad03e7537e44c9147472279c62e16853f8dcaad2adebf8076ae738538f: b0-r1, b0-r2; fonte 72234f9266cff1d0c3ff076961538dfc107d89c5; runner 947974a62c4b60eef9fdcf6dd9e2e0ce6efc4805; observados [{"model":{"status":"available","value":"claude-haiku-5-5"},"revision":{"reason":"not_reported","status":"unavailable"}}]; certificações 0/2.
  Acurácia 0/0; cobertura 0/0; itens inicial/final 0/0 de 8; correções 2; protocolo 0, comportamento 4, infraestrutura 0, timeouts 0, orçamento 0 run(s).
  Baselines brutos por run (não definem equivalência): [{"run":"b0-r1","baselineHash":"5767bc442fe04ff555d858bd7eb78884c9f79023ea693cf0439d69c84cb9888a","attempts":[{"item":"entity:Task","number":1,"hash":"5767bc442fe04ff555d858bd7eb78884c9f79023ea693cf0439d69c84cb9888a"},{"item":"entity:Task","number":2,"hash":"5767bc442fe04ff555d858bd7eb78884c9f79023ea693cf0439d69c84cb9888a"}]},{"run":"b0-r2","baselineHash":"d3b1b08521f4a3329722ffdfc7b8f8eec5bc210db1fd9791f890da4722cf351e","attempts":[{"item":"entity:Task","number":1,"hash":"d3b1b08521f4a3329722ffdfc7b8f8eec5bc210db1fd9791f890da4722cf351e"},{"item":"entity:Task","number":2,"hash":"d3b1b08521f4a3329722ffdfc7b8f8eec5bc210db1fd9791f890da4722cf351e"}]}].
