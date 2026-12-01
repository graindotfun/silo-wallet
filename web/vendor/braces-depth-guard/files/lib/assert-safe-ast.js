'use strict';
// Proposal only: bound AST walkers and parent traversals before recursive work.
module.exports = ast => {
  const stack = [[ast, 0]];
  const seen = new Set();
  let discovered = 1;
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (!node || typeof node !== 'object') throw new SyntaxError('Invalid braces AST');
    if (depth > 128) throw new SyntaxError('Braces AST depth exceeds proposal limit');
    if (seen.has(node)) throw new SyntaxError('Repeated braces AST node');
    seen.add(node);
    // expand follows .parent separately; valid parser trees have acyclic parent chains.
    const parents = new Set([node]);
    let parent = node.parent, parentDepth = 0;
    while (parent) {
      if (typeof parent !== 'object' || parents.has(parent) || ++parentDepth > 128) {
        throw new SyntaxError('Invalid or excessive braces parent chain');
      }
      parents.add(parent);
      parent = parent.parent;
    }
    if (node.nodes) {
      if (!Array.isArray(node.nodes)) throw new SyntaxError('Invalid braces AST children');
      // Check the enqueue budget first, before a wide AST can allocate the work stack.
      if (node.nodes.length > 65536 - discovered) throw new SyntaxError('Braces AST node count exceeds proposal limit');
      discovered += node.nodes.length;
      for (const child of node.nodes) stack.push([child, depth + 1]);
    }
  }
};
