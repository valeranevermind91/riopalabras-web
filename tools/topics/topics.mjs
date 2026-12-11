// Topic sets (design phase, scratch tooling, not wired into the app). The candidate topics: the owner's eight plus six the dictionary may support better.
export const TOPICS = [
  { id: 'supermarket', ru: 'Супермаркет и продукты', hint: 'buying food and household goods: products, produce, meat, dairy, bread, packaging, weights, prices at checkout, the feria and the almacén' },
  { id: 'cafe', ru: 'Кафе и ресторан', hint: 'eating and drinking out: menu, ordering, dishes, drinks, the bill, tips, the waiter, asado, bar' },
  { id: 'health', ru: 'Врач и аптека', hint: 'doctor, pharmacy, symptoms, body parts when ill, medicine, appointments, insurance (mutualista, emergencia)' },
  { id: 'transport', ru: 'Транспорт и такси', hint: 'bus, taxi, ride apps, car, fuel, tickets, directions, traffic, travelling around town and country' },
  { id: 'housing', ru: 'Аренда и дом', hint: 'renting and living at home: contract, landlord, deposit, rooms, furniture, appliances, repairs, utilities (luz, agua, gastos comunes)' },
  { id: 'bank', ru: 'Банк и документы', hint: 'bank, money, payments, paperwork, residence and ID (cédula, trámite), offices, taxes, forms, signing' },
  { id: 'slang', ru: 'Разговор и сленг', hint: 'colloquial and slang Uruguayan/Rioplatense speech: informal words, fillers, reactions, how friends talk' },
  { id: 'polite', ru: 'Вежливость и приветствия', hint: 'greetings, farewells, thanks, apologies, polite requests, small talk openers, introductions, wishes' },
  // candidates the dictionary may support
  { id: 'work', ru: 'Работа и учеба', hint: 'job, office, colleagues, salary, meetings, school, university, exams' },
  { id: 'family', ru: 'Семья и люди', hint: 'family members, relationships, friends, describing people, age, character, feelings about others' },
  { id: 'shopping', ru: 'Одежда и покупки', hint: 'clothes, shoes, shops other than food, sizes, trying on, returns, discounts, appearance' },
  { id: 'phone', ru: 'Связь и интернет', hint: 'phone, SIM, mobile plans, internet, wifi, apps, messages, devices, social media' },
  { id: 'leisure', ru: 'Отдых, мате и погода', hint: 'free time, mate, beach, sport, football, parties, holidays, trips, weather, nature, animals outdoors' },
  { id: 'time', ru: 'Время, числа и даты', hint: 'telling time, dates, days, months, numbers, quantities, frequency, calendar words, schedules' },
  // added later, on its own (one-topic.mjs)
  { id: 'sport', ru: 'Спорт и спортзал', hint: 'everyday sport in Uruguay: the gym (classes, machines, weights, monthly fee, signing up), football (the match, the pitch, playing with friends, watching), running (the rambla), swimming (the pool, the club), kit and clothes for it, the body while training, small injuries, the medical fitness certificate (carné de salud)' },
]
export const IDS = TOPICS.map((t) => t.id)
