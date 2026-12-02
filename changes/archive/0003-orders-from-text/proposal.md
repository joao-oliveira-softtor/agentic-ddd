---
id: "0003"
title: "orders from text"
status: applied
origin: code-first
delta:
  added:
    - "valueobject:CreateOrderProps"
    - "valueobject:OrderItem"
    - "valueobject:OrderItemInput"
  modified:
    - "entity:Order"
    - "event:OrderCreated"
    - "usecase:cancel_order"
    - "usecase:confirm_order"
    - "usecase:create_order"
  removed: []
acceptance: []
---

## Motivo

O texto `orders.agentic` passa a ser a fonte do módulo; decorators e esquemas gerados a partir dele (#216).
