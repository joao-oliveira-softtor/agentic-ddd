// Appendix B texts of the business language plan.
export const SHOP = `module shop

entity Product "A product." {
  states draft | published

  static create(id: string): Product "Creates a draft product." {
    emits ProductCreated
  }

  publish() "Publishes a draft." {
    draft -> published
  }
}

event ProductCreated of Product "A product was created." {
  productId: string
}

port ProductRepository of Product "Stores products." {
  save(product: Product) "Saves a product."
  findById(id: string): Product "Finds a product by id."
}

usecase create_product "Creates a product." {
  when "When a new product arrives."
  unless "For a product that already exists."
  input {
    product_id: string
    note?: string
  }
  output {
    product_id: string
  }
  uses Product.create
  emits ProductCreated
  needs ProductRepository
}`;

export const SHOP_OPERATOR =
  SHOP.replace(
    '  states draft | published\n',
    '  states draft | published\n  contains Price, Variant\n  references Supplier\n',
  ) +
  `

value Price "A price." {
  amount: number
}

entity Variant "A variant of a product." {
}

entity Supplier "A supplier." {
}

operator shop-operator "Operates the shop." {
  instructions "Create products when asked."
  can create_product
  approval create_product
}`;

// Appendix C of phase 4: relation, approval and field constraints.
export const SHOP_MONEY = `module shop

entity Cart "Um carrinho." {
  states open | closed
  contains Line

  rule fechado-tem-itens "Um carrinho só fecha com ao menos uma linha."
    example given "um carrinho vazio" when "ele é fechado" then "o fechamento é rejeitado"

  static open(id: string): Cart "Abre um carrinho."
  close() "Fecha o carrinho." {
    open -> closed
    emits CartClosed
  }
}

entity Line "Uma linha do carrinho." {
  states active
}

value Money "Um valor." {
  amount: number min 0 "Valor em reais"
  note?: string
}

event CartClosed of Cart "Fechado." {
  items: Money[]
}

usecase close_cart "Fecha um carrinho." {
  when "Quando o cliente termina."
  input {
    cart_id: string min 1 "Id do carrinho"
    items: Money[] min 1
  }
  output {
    status: string values "closed"
  }
  uses Cart.close
  emits CartClosed
}

operator cart-operator "Opera carrinhos." {
  instructions "Feche carrinhos."
  can close_cart
  approval close_cart
}
`;
