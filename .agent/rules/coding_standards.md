# Coding Standards & Rules

- **Strict Typing**: Sử dụng TypeScript cho toàn bộ logic logic frontend/backend.
- **Docker-First**: Mọi thay đổi về hạ tầng phải được kiểm tra qua `docker-compose`.
- **Naming Convention**:
  - Files: `snake_case` hoặc `kebab-case`.
  - Components: `PascalCase`.
  - Functions/Variables: `camelCase`.
- **Security**: Không hardcode secret, luôn sử dụng biến môi trường.
