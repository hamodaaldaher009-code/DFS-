import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AccessGuard } from "./components/AccessGuard";
import Home from "./pages/Home";
import RestaurantsPage from "./pages/restaurants";
import RestaurantDetailPage from "./pages/restaurant-detail";
import BookingPage from "./pages/booking";
import ReservePage from "./pages/reserve";
import CheckoutPage from "./pages/checkout";
import OtpPage from "./pages/otp";
import ConfirmationPage from "./pages/confirmation";
import RegistrationPage from "./pages/registration";
import LoginPage from "./pages/login";
import DashboardPage from "./pages/dashboard";

function Router() {
  return (
    <Switch>
      {/* Public visitor routes */}
      <Route path="/" component={Home} />
      <Route path="/restaurants" component={RestaurantsPage} />
      <Route path="/restaurant/:id" component={RestaurantDetailPage} />
      <Route path="/booking" component={BookingPage} />
      <Route path="/reserve/:id" component={ReservePage} />
      <Route path="/checkout" component={CheckoutPage} />
      <Route path="/otp" component={OtpPage} />
      <Route path="/confirmation" component={ConfirmationPage} />
      <Route path="/registration" component={RegistrationPage} />
      {/* Admin routes — no geo restriction */}
      <Route path="/login" component={LoginPage} />
      <Route path="/dashboard" component={DashboardPage} />
      {/* Fallback */}
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <AccessGuard>
            <Router />
          </AccessGuard>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
