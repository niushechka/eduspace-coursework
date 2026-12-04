import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { matchesCatalogQuery } from './catalog.js'

const course = {
  title: 'UX-исследования',
  description: 'Методы интервью и юзабилити',
  teacher: 'Виктория Кантарович',
  teacherFullName: 'Кантарович Виктория Сергеевна',
}

describe('matchesCatalogQuery', () => {
  it('пустой запрос пропускает все курсы', () => {
    assert.equal(matchesCatalogQuery(course, ''), true)
    assert.equal(matchesCatalogQuery(course, '   '), true)
  })

  it('ищет по названию и описанию', () => {
    assert.equal(matchesCatalogQuery(course, 'UX'), true)
    assert.equal(matchesCatalogQuery(course, 'интервью'), true)
    assert.equal(matchesCatalogQuery(course, 'Python'), false)
  })

  it('находит курс по фамилии и частям ФИО преподавателя', () => {
    assert.equal(matchesCatalogQuery(course, 'Кантарович'), true)
    assert.equal(matchesCatalogQuery(course, 'кантарович'), true)
    assert.equal(matchesCatalogQuery(course, 'Сергеевна'), true)
    assert.equal(matchesCatalogQuery(course, 'Кантарович Виктория'), true)
    assert.equal(matchesCatalogQuery(course, 'Виктория Сергеевна'), true)
    assert.equal(matchesCatalogQuery(course, 'Сидоров'), false)
  })
})
