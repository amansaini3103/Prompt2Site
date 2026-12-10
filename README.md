# Prompt2Site

Prompt2Site is an AI-powered website builder that turns a natural-language prompt into a complete website. It includes project generation, conversational revisions, live previewing, publishing, and project management.

**Live demo:** [prompt2-site.vercel.app](https://prompt2-site.vercel.app)

## Features

- Generate React websites from text prompts
- Review and revise generated websites through AI chat
- Live preview projects while building
- Save and manage multiple projects
- Edit and update project files
- Publish projects and open public project URLs
- Register, log in, and maintain user-specific sessions
- Download generated project files as a ZIP

## Tech Stack

### Frontend

- React 19
- Vite 8
- React Router
- Tailwind CSS 4
- Axios
- Sandpack
- JSZip
- Lucide React

### Backend

- Node.js
- Express 5
- MongoDB with Mongoose
- JWT authentication
- OpenRouter and the Vercel AI SDK
- Zod

## Project Structure

```text
Prompt2Site/
├── client/          # React frontend
│   └── src/
│       ├── api/
│       ├── components/
│       ├── context/
│       ├── pages/
│       └── utils/
└── server/          # Express API
    ├── config/
    ├── controllers/
    ├── middleware/
    ├── models/
    ├── routes/
    └── services/
```

## Getting Started

### Prerequisites

- Node.js 18 or newer
- npm
- MongoDB database
- OpenRouter API key

### 1. Clone the repository

```bash
git clone https://github.com/amansaini3103/Prompt2Site.git
cd Prompt2Site
```

### 2. Configure the backend

Create `server/.env`:

```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
OPENROUTER_API_KEY=your_openrouter_api_key
OPEN_ROUTER_MODEL=openrouter/free
ORIGINS=http://localhost:5173
PORT=3000
NODE_ENV=development
```

You may also use `OPENROUTER_MODEL` instead of `OPEN_ROUTER_MODEL`.

### 3. Start the backend

```bash
cd server
npm install
npm run dev
```

The API will run at `http://localhost:3000`.

### 4. Configure the frontend

Create `client/.env`:

```env
VITE_BASE_URL=http://localhost:3000
```

### 5. Start the frontend

```bash
cd client
npm install
npm run dev
```

Open the local Vite URL shown in the terminal, usually `http://localhost:5173`.

## Available Scripts

### Frontend

Run these commands inside `client/`:

```bash
npm run dev
npm run build
npm run lint
npm run preview
```

### Backend

Run these commands inside `server/`:

```bash
npm start
npm run dev
```

## API Overview

### Authentication

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

### Projects

- `POST /api/projects`
- `GET /api/projects`
- `GET /api/projects/:id`
- `DELETE /api/projects/:id`
- `PUT /api/projects/:id/files`
- `POST /api/projects/:id/publish`
- `GET /api/projects/public/:id`
- `POST /api/projects/:id/chat`
- `POST /api/projects/:id/chat/cancel`

## Deployment

The frontend is hosted on Vercel at:

- [https://prompt2-site.vercel.app](https://prompt2-site.vercel.app)

For production, configure `VITE_BASE_URL` on the frontend deployment and set `ORIGINS` on the backend to the deployed frontend URL. The backend should have `MONGODB_URI`, `JWT_SECRET`, `OPENROUTER_API_KEY`, `NODE_ENV=production`, and its chosen model configured as environment variables.

## Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Commit your changes.
4. Open a pull request.

## License

This project currently does not include a license file.
