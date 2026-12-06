# Octo Vet · Jersey Dairy Farm

Dashboard local para experimentar o motor de simulação Octo Vet 1.1.0 no VS Code.

## Requisitos

- Node.js 20 ou superior
- VS Code
- Extensão Live Server é opcional. O projeto usa Vite para servir os módulos ES.

## Instalação

Abra esta pasta no VS Code e execute no terminal:

```bash
npm install
```

## Executar o dashboard

```bash
npm run serve
```

Abra o endereço local mostrado pelo Vite, normalmente `http://127.0.0.1:5173`.

## Executar os testes

Em outro terminal:

```bash
npm test
```

A suíte usa o test runner nativo do Node.js (`node:test`), sem Jest ou Vitest.

## Verificação sintática

```bash
npm run check
```

## Estrutura

```text
OctoVet_VSCode/
├── index.html
├── package.json
├── README.md
├── src/
│   ├── app.js
│   ├── styles.css
│   └── engine/
│       └── octo-vet-engine.mjs
└── tests/
    └── engine.test.mjs
```

## O que já funciona

- Simulação com cenário demonstrativo de cinco vacas Jersey.
- Iniciar, pausar, avançar um passo e reiniciar.
- Velocidades de 1×, 4×, 12× e 30×.
- Indicadores de rebanho, serviços, filas e alertas de água.
- Visualização do estado de cada vaca e perfil individual.
- Ocupação e disponibilidade das estações.
- Fluxo de eventos operacionais.
- Diagnóstico de invariantes do motor.

## Limites desta versão

Este pacote é uma bancada de testes local, não o produto final. Ainda não possui persistência entre sessões, backend, autenticação, banco de dados, modelo 3D ou integração com sensores reais.

Os parâmetros de bem-estar são regras abstratas da simulação e não substituem avaliação ou orientação veterinária.
