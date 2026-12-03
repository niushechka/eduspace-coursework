import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import AdminDataProvider from './context/AdminDataProvider.jsx'
import AuthProvider from './context/AuthProvider.jsx'
import RealtimeProvider from './context/RealtimeProvider.jsx'
import StudentDataProvider from './context/StudentDataProvider.jsx'
import TeacherDataProvider from './context/TeacherDataProvider.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <RealtimeProvider>
          <StudentDataProvider>
            <TeacherDataProvider>
              <AdminDataProvider>
                <App />
              </AdminDataProvider>
            </TeacherDataProvider>
          </StudentDataProvider>
        </RealtimeProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
