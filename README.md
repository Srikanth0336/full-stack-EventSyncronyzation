# 📅 EventSyncro - Real-Time Event Management System

**EventSyncro** is a robust project management and event coordination platform designed for seamless real-time collaboration. It allows users to create events, invite participants, and manage attendance status updates instantly via high-efficiency socket communication and persistent MySQL storage.

---

## 🚀 Key Features

-   **User Authentication**: Secure Login/Registration with JWT-based management and Bcrypt password hashing.
-   **Event Management**: Create, view, update, and delete events with details like location, date, and time.
-   **Invitation System**: Invite users to events and monitor their attendance status (Pending, Accepted, Rejected).
-   **Real-Time Sync**: Instant notifications and status updates across connected clients using **Socket.io**.
-   **MySQL Persistence**: Enterprise-grade data storage with automated table initialization on startup.
-   **Dynamic Dashboard**: A central hub to track upcoming and managed events.

---

## 🛠️ Tech Stack

-   **Backend**: Node.js & Express.js
-   **Database**: MySQL (with `mysql2/promise` connection pooling)
-   **Real-time engine**: Socket.io
-   **Security**: JSON Web Tokens (JWT) & Bcrypt.js
-   **Frontend**: HTML5, CSS3, JavaScript (Frontend assets served from the `/public` directory)
-   **Environment Management**: Dotenv

---

## 📂 Project Structure

```text
EventSyncro/
├── public/             # Frontend assets (Static HTML, CSS, JS)
├── src/
│   ├── routes/         # API Route handlers (Auth, Events, Participants, Users)
│   ├── middleware/     # Custom Express middleware (Authentication, etc.)
│   └── database.js     # MySQL Database connection and schema initialization
├── .env                # Environment configuration (Sensitive info)
├── server.js           # Application entry point and Socket.io setup
└── package.json        # Project dependencies and scripts
```

---

## ⚙️ Installation & Setup

### 1. Prerequisites
Ensure you have the following installed on your machine:
-   **Node.js** (v14+)
-   **MySQL Server**
-   **Git** (optional)

### 2. Clone the Repository
```bash
git clone <repository-url>
cd EventSyncro
```

### 3. Install Dependencies
```bash
npm install
```

### 4. Environment Configuration
Create a `.env` file in the root directory and add the following configuration:
```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=eventsyncro
PORT=3000
JWT_SECRET=your_super_secret_key
```

### 5. Running the Application
The application handles database creation and table setup automatically on launch.
-   **Production**: `npm start`
-   **Development**: `npm run dev`

Access the application at: `http://localhost:3000`

---

## 🔌 API Documentation

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/auth/register` | POST | Register a new user |
| `/api/auth/login` | POST | Authenticate user and receive JWT |
| `/api/events` | GET/POST | Fetch user events / Create a new event |
| `/api/participants` | GET/POST | Manage event attendance and invitations |
| `/api/users/me` | GET | Retrieve current authenticated user profile |

---

## 📝 License
Distributed under the **ISC License**. See `LICENSE` for more information (if applicable).
