import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";

import { AuthProvider } from "@/context/AuthContext";
import { CompanyProvider } from "@/context/CompanyContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ProtectedRoute, RedirectIfAuthed } from "@/components/ProtectedRoute";
import { AppShell } from "@/components/AppShell";

import Login from "@/pages/Login";
import Signup from "@/pages/Signup";
import ForgotPassword from "@/pages/ForgotPassword";
import Dashboard from "@/pages/Dashboard";
import Companies from "@/pages/Companies";
import Expenses from "@/pages/Expenses";
import Income from "@/pages/Income";
import Purchases from "@/pages/Purchases";
import Projects from "@/pages/Projects";
import ProjectDetail from "@/pages/ProjectDetail";
import Employees from "@/pages/Employees";
import Loans from "@/pages/Loans";
import LoanDetail from "@/pages/LoanDetail";
import Assets from "@/pages/Assets";
import Budgets from "@/pages/Budgets";
import Notes from "@/pages/Notes";
import Reminders from "@/pages/Reminders";
import Reports from "@/pages/Reports";

function App() {
    return (
        <div className="App font-body">
            <BrowserRouter>
                <ThemeProvider>
                    <AuthProvider>
                        <CompanyProvider>
                            <Routes>
                                {/* Public auth routes */}
                                <Route
                                    path="/login"
                                    element={
                                        <RedirectIfAuthed>
                                            <Login />
                                        </RedirectIfAuthed>
                                    }
                                />
                                <Route
                                    path="/signup"
                                    element={
                                        <RedirectIfAuthed>
                                            <Signup />
                                        </RedirectIfAuthed>
                                    }
                                />
                                <Route
                                    path="/forgot-password"
                                    element={
                                        <RedirectIfAuthed>
                                            <ForgotPassword />
                                        </RedirectIfAuthed>
                                    }
                                />

                                {/* Protected app */}
                                <Route
                                    element={
                                        <ProtectedRoute>
                                            <AppShell />
                                        </ProtectedRoute>
                                    }
                                >
                                    <Route path="/" element={<Navigate to="/dashboard" replace />} />
                                    <Route path="/dashboard" element={<Dashboard />} />
                                    <Route path="/companies" element={<Companies />} />
                                    <Route path="/expenses" element={<Expenses />} />
                                    <Route path="/income" element={<Income />} />
                                    <Route path="/purchases" element={<Purchases />} />
                                    <Route path="/projects" element={<Projects />} />
                                    <Route path="/projects/:projectId" element={<ProjectDetail />} />
                                    <Route path="/employees" element={<Employees />} />
                                    <Route path="/loans" element={<Loans />} />
                                    <Route path="/loans/:loanId" element={<LoanDetail />} />
                                    <Route path="/assets" element={<Assets />} />
                                    <Route path="/budgets" element={<Budgets />} />
                                    <Route path="/notes" element={<Notes />} />
                                    <Route path="/reminders" element={<Reminders />} />
                                    <Route path="/reports" element={<Reports />} />
                                </Route>

                                <Route path="*" element={<Navigate to="/dashboard" replace />} />
                            </Routes>
                            <Toaster position="top-right" richColors closeButton />
                        </CompanyProvider>
                    </AuthProvider>
                </ThemeProvider>
            </BrowserRouter>
        </div>
    );
}

export default App;
