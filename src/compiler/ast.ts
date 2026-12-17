import ts from 'typescript';

// Acha a ClassDeclaration pelo decorator que começa na linha do source (e pelo nome, se dado); null se não achar.
export function findDecoratedClass(
  sf: ts.SourceFile,
  line: number,
  name?: string,
): ts.ClassDeclaration | null {
  const visit = (node: ts.Node): ts.ClassDeclaration | undefined => {
    if (
      ts.isClassDeclaration(node) &&
      (name === undefined || node.name?.text === name) &&
      (ts.getDecorators(node) ?? []).some(
        (d) =>
          sf.getLineAndCharacterOfPosition(d.expression.getStart(sf)).line +
            1 ===
          line,
      )
    )
      return node;
    return ts.forEachChild(node, visit);
  };
  return visit(sf) ?? null;
}

// O IR guarda `String(key)` do decorator: `'cancel'() {}` e `cancel() {}` são `cancel`.
const nameText = (n: ts.PropertyName): string =>
  'text' in n ? n.text : n.getText();

// Acha a implementação (a que tem corpo; não uma assinatura de overload) do método pelo nome (e por ser estático ou não, se dado); a linha do @Invariant de um método não é a do @AgentMethod.
export function findMethod(
  cls: ts.ClassDeclaration,
  name: string,
  isStatic?: boolean,
): ts.MethodDeclaration | null {
  return (
    cls.members.find(
      (m): m is ts.MethodDeclaration =>
        ts.isMethodDeclaration(m) &&
        m.body !== undefined &&
        nameText(m.name) === name &&
        (isStatic === undefined ||
          isStatic ===
            (ts.getModifiers(m) ?? []).some(
              (x) => x.kind === ts.SyntaxKind.StaticKeyword,
            )),
    ) ?? null
  );
}
