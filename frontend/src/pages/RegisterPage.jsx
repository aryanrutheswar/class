import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, GraduationCap, Mail, User } from "lucide-react";
import ApolloLogo from "../components/ApolloLogo";
import AuthEditorialPanel from "../components/AuthEditorialPanel";
import PasswordInput from "../components/PasswordInput";
import { useAuth } from "../context/AuthContext";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    email: "",
    password: "",
    university: "",
    major: "",
    graduation_year: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register({
        full_name: form.full_name,
        username: form.username,
        email: form.email,
        password: form.password,
        university: form.university,
        major: form.major,
        graduation_year: form.graduation_year
          ? parseInt(form.graduation_year, 10)
          : null,
      });
      navigate("/");
    } catch (err) {
      setError(err.message || "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 sm:p-6 py-10 theme-transition"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5">
          <AuthEditorialPanel mode="register" />
        </div>

        <div className="lg:col-span-7 w-full max-w-lg mx-auto space-y-6">
          <div className="text-center lg:text-left space-y-2">
            <div className="lg:hidden flex justify-center">
              <ApolloLogo className="h-12" />
            </div>
            <span className="cc-label-line justify-center lg:justify-start">
              Student Registration
            </span>
            <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
              Join ClassConnect
            </h1>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Connect with peers, share achievements, and collaborate in real time
            </p>
          </div>

        <form onSubmit={handleSubmit} className="cc-card p-5 sm:p-7 rounded-2xl space-y-4">
          {error && (
            <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-400">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="reg-fullname"
                className="text-xs font-semibold block"
                style={{ color: "var(--text-secondary)" }}
              >
                Full Name
              </label>
              <input
                id="reg-fullname"
                type="text"
                required
                value={form.full_name}
                onChange={handleChange("full_name")}
                placeholder="Full name"
                className="cc-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reg-username"
                className="text-xs font-semibold block"
                style={{ color: "var(--text-secondary)" }}
              >
                Username
              </label>
              <div className="relative">
                <User
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  id="reg-username"
                  type="text"
                  required
                  value={form.username}
                  onChange={handleChange("username")}
                  placeholder="username"
                  className="cc-input w-full pl-9 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Student Email
            </label>
            <div className="relative">
              <Mail
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                id="reg-email"
                type="email"
                required
                value={form.email}
                onChange={handleChange("email")}
                placeholder="Email address"
                className="cc-input w-full pl-10 pr-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5 sm:col-span-1">
              <label
                htmlFor="reg-university"
                className="text-xs font-semibold block"
                style={{ color: "var(--text-secondary)" }}
              >
                University
              </label>
              <div className="relative">
                <GraduationCap
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  id="reg-university"
                  type="text"
                  value={form.university}
                  onChange={handleChange("university")}
                  placeholder="University"
                  className="cc-input w-full pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-1">
              <label
                htmlFor="reg-major"
                className="text-xs font-semibold block"
                style={{ color: "var(--text-secondary)" }}
              >
                Major
              </label>
              <input
                id="reg-major"
                type="text"
                value={form.major}
                onChange={handleChange("major")}
                placeholder="Major"
                className="cc-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-1">
              <label
                htmlFor="reg-grad"
                className="text-xs font-semibold block"
                style={{ color: "var(--text-secondary)" }}
              >
                Class Year
              </label>
              <input
                id="reg-grad"
                type="number"
                min={1990}
                max={2040}
                value={form.graduation_year}
                onChange={handleChange("graduation_year")}
                className="cc-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-password"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Password (min. 8 characters)
            </label>
            <PasswordInput
              id="reg-password"
              minLength={8}
              value={form.password}
              onChange={handleChange("password")}
              placeholder="Create a strong password"
              autoComplete="new-password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="cc-btn-accent cc-pill-btn w-full py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <span>{submitting ? "Creating account..." : "Create Account"}</span>
            <ArrowRight size={16} className="cc-pill-arrow" />
          </button>

          <p
            className="text-center text-xs pt-2"
            style={{ color: "var(--text-secondary)" }}
          >
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-semibold hover:underline"
              style={{ color: "var(--accent-ink)" }}
            >
              Sign in
            </Link>
          </p>
        </form>
        </div>
      </div>
    </div>
  );
}
