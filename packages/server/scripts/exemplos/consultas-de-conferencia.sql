-- Rodar na réplica, depois da carga inicial. As duas consultas não podem devolver linha.

-- 1. Saldo diferente entre a tabela antiga e a nova
SELECT s.loja_id, s.produto_id, s.quantidade AS antes, a.quantidade AS depois
FROM saldos s
JOIN saldo_atual a USING (loja_id, produto_id)
WHERE s.quantidade <> a.quantidade
ORDER BY s.loja_id, s.produto_id;

-- 2. Produto com movimento e sem linha na tabela nova
SELECT DISTINCT m.loja_id, m.produto_id
FROM movimentos_estoque m
LEFT JOIN saldo_atual a USING (loja_id, produto_id)
WHERE a.produto_id IS NULL;
