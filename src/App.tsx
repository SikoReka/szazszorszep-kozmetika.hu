import { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import About from './components/About';
import Brands from './components/Brands';
import Treatments from './components/Treatments';
import LoyaltySection from './components/LoyaltySection';
import Testimonials from './components/Testimonials';
import Gallery from './components/Gallery';
import Contact from './components/Contact';
import Footer from './components/Footer';
import BookingModal from './components/BookingModal';
import LoyaltyCard from './components/LoyaltyCard';
import SalonAdmin from './components/SalonAdmin';
import PrivacyPolicy from './components/PrivacyPolicy';
import BookingPolicy from './components/BookingPolicy';
import AdminGuide from './components/AdminGuide';
import './App.css';

function App() {
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openBooking = () => setIsBookingOpen(true);

  // Útvonal-választó (kezelve a kis- és nagybetűket, valamint az esetleges záró perjelet)
  const normalizedPath = currentPath.toLowerCase().replace(/\/+$/, '') || '/';

  if (normalizedPath === '/kartya' || normalizedPath === '/klub') {
    return <LoyaltyCard />;
  }

  if (normalizedPath === '/szalon-admin' || normalizedPath === '/admin') {
    return <SalonAdmin />;
  }

  if (normalizedPath === '/adatkezeles' || normalizedPath === '/adatvedelem') {
    return <PrivacyPolicy />;
  }

  if (normalizedPath === '/hazirend' || normalizedPath === '/szabalyzat') {
    return <BookingPolicy />;
  }

  if (normalizedPath === '/utmutato' || normalizedPath === '/admin-sugo' || normalizedPath === '/kezikonyv') {
    return <AdminGuide />;
  }

  if (normalizedPath === '/foglalas') {
    return <BookingModal isOpen={true} standalone={true} onClose={() => (window.location.href = '/')} />;
  }

  return (
    <div className="app-container">
      <Navbar onOpenBooking={openBooking} />
      <main>
        <Hero onOpenBooking={openBooking} />
        <About />
        <Brands />
        <Treatments onOpenBooking={openBooking} />
        <LoyaltySection />
        <Testimonials />
        <Gallery />
        <Contact onOpenBooking={openBooking} />
      </main>
      <Footer />
      <BookingModal isOpen={isBookingOpen} onClose={() => setIsBookingOpen(false)} />
    </div>
  );
}

export default App;
