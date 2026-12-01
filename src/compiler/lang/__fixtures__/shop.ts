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
