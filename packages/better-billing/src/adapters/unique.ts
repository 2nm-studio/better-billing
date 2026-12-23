import { isUniqueViolation as recognized } from '@better-auth/core/db/internal'

/** L'erreur vient-elle d'une valeur déjà prise ? Quel que soit l'ORM et la base. */
export const isUniqueViolation = (error: unknown): boolean => recognized(error)
