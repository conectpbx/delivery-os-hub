/**
 * Regras centrais de contagem de entregas.
 *
 * Entregas "canceladas" (recusadas, canceladas pelo cliente ou sem corrida)
 * nunca devem entrar em receita, quilometragem, tempo trabalhado, metas,
 * desafios ou relatórios — mas continuam visíveis no histórico.
 */

export type CountableDelivery = { status?: string | null };

/** Entrega que participa de métricas financeiras/operacionais. */
export function isCountable(delivery: CountableDelivery): boolean {
  return delivery.status !== "cancelada";
}

/** Filtra apenas as entregas que contam para cálculos. */
export function countableDeliveries<T extends CountableDelivery>(deliveries: T[]): T[] {
  return deliveries.filter(isCountable);
}
