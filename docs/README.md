# ♻️ EcoRota — Rastreador de Coleta & Sustentabilidade

Projeto desenvolvido como **Avaliação Formativa** da Unidade Curricular **Programação para Dispositivos Móveis (PPDM)** — Habilitação Técnica em Desenvolvimento de Sistemas (**SENAI-SP**).

* **Integrantes da Equipe:** [Seu Nome Aqui]
* **Turma:** [Sua Turma SENAI]
* **Tecnologias:** React Native, Expo SDK 57, TypeScript, SQLite, AsyncStorage

---

## 🎯 Problema & Solução

* **Problema:** Dificuldade de mapear pontos de descarte irregular de resíduos ou locais de reciclagem comunitária com comprovação visual e geográfica offline.
* **Solução:** O **EcoRota** permite que agentes ambientais e cidadãos cadastrem pontos de coleta com coordenadas GPS automáticas, foto de evidência, classificação do resíduo, monitoramento de deslocamento via acelerômetro e lembretes locais.

---

## 📱 Prototipagem UI/UX & Telas em Execução

### Wireframe (Figma)
![Wireframe](./docs/wireframe-figma.png)

### Modo Claro (Light Mode) vs Modo Escuro (Dark Mode)
| Modo Claro (Light) | Modo Escuro (Dark) |
| :---: | :---: |
| ![Light Mode](./docs/tela-light-mode.png) | ![Dark Mode](./docs/tela-dark-mode.png) |

---

## 🗄️ Modelagem de Dados & Arquitetura

### 1. Banco de Dados Relacional (`SQLite` — Tabela `coletas`)
| Campo | Tipo SQL | Descrição |
| :--- | :--- | :--- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Identificador único do registro |
| `titulo_ponto` | `TEXT NOT NULL` | Nome ou referência do local |
| `peso_kg` | `REAL NOT NULL` | Peso estimado do material em kg |
| `tipo_residuo` | `TEXT` | Categoria (Plástico, Vidro, Eletrônico, etc.) |
| `latitude` | `REAL NOT NULL` | Coordenada de latitude capturada via GPS |
| `longitude` | `REAL NOT NULL` | Coordenada de longitude capturada via GPS |
| `status_movimento` | `TEXT NOT NULL` | Estado detectado pelo acelerômetro no momento do registro |
| `imagem_uri` | `TEXT` | Caminho local (`URI`) da foto capturada pela câmera |
| `data_hora` | `TEXT NOT NULL` | Data e hora da criação do registro |
| `status` | `TEXT NOT NULL` | Estado da coleta (`Aguardando Coleta` ou `Coletado ✅`) |

### 2. Persistência Chave-Valor (`AsyncStorage`)
* `@ecorota:theme`: Armazena a preferência visual do usuário (`light` ou `dark`).
* `@ecorota:user_name`: Armazena o nome personalizado do agente ambiental.

### 3. Regra de Negócio do Acelerômetro
Utiliza a magnitude do vetor de aceleração tridimensional:
$$A = \sqrt{x^2 + y^2 + z^2}$$
* Se $A > 1.5$: Exibe **`🚶 Em Deslocamento (Caminhada Ativa)`**.
* Se $A \le 1.5$: Exibe **`🛑 Parado no Ponto de Coleta`**.

---

## 🚀 Manual de Instalação e Execução

1. **Clone o repositório:**
   ```bash
   git clone [https://github.com/seu-usuario/ecorota-app.git](https://github.com/seu-usuario/ecorota-app.git)
   cd ecorota-app