import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

export function database() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../drizzle/0000_workbench.sql',import.meta.url),'utf8'))
  return recordDatabase(db)
}

export function recordDatabase(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql)
      return { bind(...args) {
        return {
          first:async () => statement.get(...args),
          all:async () => ({ results:statement.all(...args) }),
          run:() => ({ meta:statement.run(...args) })
        }
      } }
    },
    async batch(statements) {
      db.exec('BEGIN')
      try {
        const results = statements.map(statement => statement.run())
        db.exec('COMMIT')
        return results
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }
}
