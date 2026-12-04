import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { validateEmail } from '../src/validation.js'

describe('validateEmail', () => {
  it('принимает допустимые адреса', () => {
    for (const email of [
      'user.name@example.com',
      'user_name@example.com',
      'user-name@example.com',
      'user123@mail.ru',
      'a@b.co',
      'User.Name@Example.COM',
    ]) {
      assert.equal(validateEmail(email), null, email)
    }
  })

  it('отклоняет пробелы и невидимые пробельные символы', () => {
    for (const email of [
      ' user@example.com',
      'user@example.com ',
      'user @example.com',
      'user@exam ple.com',
      'user@example.com\n',
      'user@example.com\t',
    ]) {
      assert.equal(validateEmail(email), 'Введите корректный email', email)
    }
  })

  it('отклоняет лишний @ и разделители', () => {
    for (const email of [
      'user@@example.com',
      'user@ex@ample.com',
      'user,name@example.com',
      'user;name@example.com',
      'user:name@example.com',
      'user<name@example.com',
      'user>name@example.com',
      'user(name@example.com',
      'user)name@example.com',
      'user[name@example.com',
      'user]name@example.com',
      'user\\name@example.com',
    ]) {
      assert.equal(validateEmail(email), 'Введите корректный email', email)
    }
  })

  it('отклоняет точки по краям локальной части и двойные точки', () => {
    for (const email of ['.user@example.com', 'user.@example.com', 'user..name@example.com']) {
      assert.equal(validateEmail(email), 'Введите корректный email', email)
    }
  })

  it('отклоняет некорректный домен', () => {
    for (const email of [
      'user@example.',
      'user@.example.com',
      'user@example',
      'user@-example.com',
      'user@example-.com',
      'user@exam..ple.com',
    ]) {
      assert.equal(validateEmail(email), 'Введите корректный email', email)
    }
  })

  it('требует непустой email', () => {
    assert.equal(validateEmail(''), 'Укажите email')
    assert.equal(validateEmail('   '), 'Укажите email')
    assert.equal(validateEmail(null), 'Укажите email')
  })
})
