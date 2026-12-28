import { ingredientGroups } from "./ingredients.mjs";

// The recipes of ZWEI. All are written for one person, because partners usually cook in
// two kitchens. Amounts are grams of an entry in ingredients.mjs, so the nutritional
// values are calculated and never entered by hand. "extras" are seasonings without
// amounts; "contains" names what they add to the recipe, for diets and exclusions.
const catalogue = [
  // Breakfast
  {
    id: "berry-porridge",
    title: "Porridge with berries",
    kind: "breakfast",
    minutes: 10,
    items: { "Oats, dry": 60, "Whole milk": 250, Blueberries: 80, Honey: 10 },
    extras: "Cinnamon, pinch of salt",
    steps: [
      "Simmer the oats in the milk with the salt for 5 minutes, stirring often.",
      "Top with the blueberries, honey and cinnamon.",
    ],
  },
  {
    id: "banana-peanut-oats",
    title: "Banana and peanut butter oats",
    kind: "breakfast",
    minutes: 10,
    items: { "Oats, dry": 60, Banana: 120, "Peanut butter": 20 },
    extras: "Water, cinnamon, pinch of salt",
    steps: [
      "Simmer the oats in 250 ml of water with the salt for 5 minutes.",
      "Mash half of the banana into the oats and slice the rest on top.",
      "Finish with the peanut butter and cinnamon.",
    ],
  },
  {
    id: "overnight-oats",
    title: "Overnight oats with apple",
    kind: "breakfast",
    minutes: 5,
    items: {
      "Oats, dry": 50,
      "Yogurt, plain": 150,
      "Whole milk": 80,
      Apple: 100,
      "Chia seeds": 10,
    },
    extras: "Cinnamon",
    steps: [
      "Grate the apple and stir it into the oats, yogurt, milk and chia seeds.",
      "Leave it covered in the fridge overnight.",
      "Stir, loosen with a splash of milk and add cinnamon.",
    ],
  },
  {
    id: "yogurt-berries-nuts",
    title: "Yogurt bowl with berries and walnuts",
    kind: "breakfast",
    minutes: 5,
    items: {
      "Greek yogurt, plain": 250,
      Raspberries: 100,
      Walnuts: 20,
      "Oats, dry": 25,
      Honey: 10,
    },
    steps: [
      "Toast the oats and walnuts in a dry pan for 3 minutes.",
      "Spoon them over the yogurt with the raspberries and honey.",
    ],
  },
  {
    id: "scrambled-eggs-toast",
    title: "Scrambled eggs on wholegrain toast",
    kind: "breakfast",
    minutes: 10,
    items: {
      "Egg, raw": 150,
      "Wholegrain bread": 80,
      Butter: 8,
      Tomato: 100,
    },
    extras: "Salt, pepper, chives",
    steps: [
      "Beat the eggs with salt. Melt the butter in a pan over a low heat.",
      "Stir the eggs slowly until they are just set.",
      "Serve on the toasted bread with sliced tomato and chives.",
    ],
  },
  {
    id: "avocado-egg-toast",
    title: "Avocado toast with egg",
    kind: "breakfast",
    minutes: 10,
    items: { "Wholegrain bread": 80, Avocado: 70, "Egg, boiled": 60 },
    extras: "Lemon juice, salt, chilli flakes",
    steps: [
      "Toast the bread. Mash the avocado with lemon juice and salt.",
      "Spread it on the toast, add the sliced egg and chilli flakes.",
    ],
  },
  {
    id: "cottage-cheese-rye",
    title: "Rye bread with cottage cheese and cucumber",
    kind: "breakfast",
    minutes: 5,
    items: { "Rye bread": 90, "Cottage cheese": 150, Cucumber: 80 },
    extras: "Pepper, chives",
    steps: [
      "Spread the cottage cheese on the bread.",
      "Top with sliced cucumber, pepper and chives.",
    ],
  },
  {
    id: "tofu-scramble",
    title: "Tofu scramble with spinach",
    kind: "breakfast",
    minutes: 15,
    items: {
      "Tofu, firm": 180,
      Spinach: 80,
      Tomato: 100,
      "Olive oil": 8,
      "Wholegrain bread": 50,
    },
    extras: "Turmeric, salt, pepper",
    steps: [
      "Crumble the tofu and fry it in the oil with turmeric for 5 minutes.",
      "Add the chopped tomato and spinach and cook until the spinach wilts.",
      "Season and serve with the toasted bread.",
    ],
  },
  {
    id: "banana-pancakes",
    title: "Banana oat pancakes",
    kind: "breakfast",
    minutes: 15,
    items: {
      Banana: 120,
      "Egg, raw": 110,
      "Oats, dry": 40,
      "Rapeseed oil": 5,
      Strawberries: 100,
    },
    steps: [
      "Mash the banana and mix it with the eggs and oats. Rest for 5 minutes.",
      "Fry small pancakes in the oil for 2 minutes on each side.",
      "Serve with the strawberries.",
    ],
  },
  {
    id: "mango-chia-pudding",
    title: "Mango chia pudding",
    kind: "breakfast",
    minutes: 5,
    items: { "Chia seeds": 30, "Whole milk": 200, Mango: 150 },
    steps: [
      "Stir the chia seeds into the milk, wait 5 minutes and stir again.",
      "Chill for at least 2 hours, then top with diced mango.",
    ],
  },
  // Meals
  {
    id: "chicken-rice-bowl",
    title: "Chicken rice bowl with broccoli",
    kind: "main",
    minutes: 25,
    items: {
      "Chicken breast, raw, skinless": 160,
      "White rice, dry": 75,
      "Broccoli, raw": 200,
      Carrot: 60,
      "Rapeseed oil": 8,
    },
    extras: "Soy sauce, ginger, garlic",
    contains: ["soy", "gluten"],
    steps: [
      "Cook the rice.",
      "Fry the sliced chicken in the oil for 6 minutes until cooked through, then set aside.",
      "Fry the broccoli and carrot with ginger, garlic and a splash of water for 5 minutes.",
      "Return the chicken, add soy sauce and serve over the rice.",
    ],
  },
  {
    id: "lemon-chicken-potatoes",
    title: "Tray-baked lemon chicken and potatoes",
    kind: "main",
    minutes: 45,
    items: {
      "Chicken breast, raw, skinless": 170,
      "Potato, raw": 300,
      Courgette: 150,
      "Olive oil": 12,
    },
    extras: "Lemon, rosemary, salt, pepper",
    steps: [
      "Heat the oven to 200 °C. Cut the potatoes small and roast them in half of the oil for 20 minutes.",
      "Add the chicken and courgette with the remaining oil, lemon and rosemary.",
      "Roast for another 20 minutes until the chicken is cooked through.",
    ],
  },
  {
    id: "chicken-pasta-spinach",
    title: "Creamy chicken pasta with spinach",
    kind: "main",
    minutes: 25,
    items: {
      "Pasta, dry": 85,
      "Chicken breast, raw, skinless": 130,
      Spinach: 100,
      "Whipping cream": 40,
      "Olive oil": 5,
    },
    extras: "Garlic, nutmeg, salt, pepper",
    steps: [
      "Cook the pasta and keep a cup of its water.",
      "Fry the diced chicken in the oil with garlic for 6 minutes until cooked through.",
      "Add the spinach, cream and some pasta water, then toss with the pasta.",
    ],
  },
  {
    id: "chicken-avocado-salad",
    title: "Chicken and avocado salad",
    kind: "main",
    minutes: 20,
    items: {
      "Chicken breast, raw, skinless": 150,
      Avocado: 80,
      Lettuce: 100,
      Tomato: 120,
      Cucumber: 100,
      "Olive oil": 8,
    },
    extras: "Lemon juice, salt, pepper",
    steps: [
      "Fry the chicken in half of the oil for 6 minutes on each side until cooked through.",
      "Toss the vegetables and avocado with lemon juice and the remaining oil.",
      "Slice the chicken and serve it on top.",
    ],
  },
  {
    id: "turkey-sandwich",
    title: "Turkey sandwich with crunchy vegetables",
    kind: "main",
    minutes: 10,
    items: {
      "Wholegrain bread": 100,
      "Turkey breast, cooked, skinless": 90,
      "Cottage cheese": 50,
      Lettuce: 30,
      Cucumber: 60,
      Tomato: 60,
    },
    extras: "Pepper",
    steps: [
      "Toast the bread and spread it with the cottage cheese.",
      "Layer the turkey, lettuce, cucumber and tomato in between.",
    ],
  },
  {
    id: "chili-con-carne",
    title: "Chili con carne",
    kind: "main",
    minutes: 35,
    items: {
      "Lean minced beef, raw": 130,
      "Kidney beans, canned": 120,
      Tomato: 250,
      "Red pepper": 80,
      Onion: 50,
      "White rice, dry": 50,
    },
    extras: "Chilli, cumin, garlic, salt",
    steps: [
      "Brown the beef with the chopped onion and red pepper.",
      "Add chopped or tinned tomatoes and the spices and simmer for 20 minutes.",
      "Stir in the drained beans, heat through and serve with the cooked rice.",
    ],
  },
  {
    id: "spaghetti-bolognese",
    title: "Spaghetti bolognese",
    kind: "main",
    minutes: 40,
    items: {
      "Pasta, dry": 85,
      "Lean minced beef, raw": 120,
      Tomato: 250,
      Carrot: 50,
      Onion: 50,
      "Olive oil": 5,
    },
    extras: "Garlic, oregano, salt, pepper",
    steps: [
      "Soften the finely diced onion and carrot in the oil, then brown the beef.",
      "Add chopped or tinned tomatoes and oregano and simmer for 25 minutes.",
      "Serve with the cooked spaghetti.",
    ],
  },
  {
    id: "beef-stuffed-peppers",
    title: "Peppers stuffed with beef and rice",
    kind: "main",
    minutes: 50,
    items: {
      "Red pepper": 300,
      "Lean minced beef, raw": 120,
      "White rice, cooked": 100,
      Tomato: 150,
      Feta: 30,
    },
    extras: "Paprika, garlic, salt",
    steps: [
      "Heat the oven to 200 °C and halve the peppers.",
      "Mix the beef, rice and spices, then fill the peppers.",
      "Pour the chopped tomatoes around them, crumble over the feta and bake for 35 minutes.",
    ],
  },
  {
    id: "beef-potato-pan",
    title: "Beef and potato pan with green beans",
    kind: "main",
    minutes: 30,
    items: {
      "Potato, boiled": 280,
      "Lean minced beef, raw": 120,
      "Green beans, cooked": 150,
      Onion: 50,
      "Rapeseed oil": 8,
    },
    extras: "Paprika, salt, pepper",
    steps: [
      "Fry the sliced boiled potatoes in the oil until golden, then set aside.",
      "Brown the beef with the onion.",
      "Add the beans and potatoes, season and heat through.",
    ],
  },
  {
    id: "pork-mushroom-cream",
    title: "Pork tenderloin with mushrooms",
    kind: "main",
    minutes: 30,
    items: {
      "Pork tenderloin, raw": 160,
      Mushrooms: 200,
      "Whipping cream": 40,
      "Potato, raw": 250,
      "Rapeseed oil": 8,
    },
    extras: "Thyme, salt, pepper",
    steps: [
      "Boil the potatoes for about 20 minutes.",
      "Fry the pork in slices for 3 minutes on each side until cooked through, then set aside.",
      "Brown the mushrooms, add the cream and thyme and return the pork to the pan.",
    ],
  },
  {
    id: "pork-pineapple-rice",
    title: "Pork stir-fry with pineapple",
    kind: "main",
    minutes: 25,
    items: {
      "Pork tenderloin, raw": 150,
      Pineapple: 120,
      "Red pepper": 120,
      "White rice, dry": 70,
      "Rapeseed oil": 8,
    },
    extras: "Soy sauce, ginger, chilli",
    contains: ["soy", "gluten"],
    steps: [
      "Cook the rice.",
      "Fry the pork strips in the oil over a high heat for 4 minutes until cooked through.",
      "Add the pepper and pineapple for 4 minutes, season with soy sauce and serve with the rice.",
    ],
  },
  {
    id: "salmon-potatoes-asparagus",
    title: "Salmon with potatoes and asparagus",
    kind: "main",
    minutes: 30,
    items: {
      "Salmon, raw": 140,
      "Potato, raw": 250,
      "Asparagus, cooked": 200,
      "Olive oil": 5,
    },
    extras: "Lemon, dill, salt",
    steps: [
      "Boil the potatoes for about 20 minutes and add the asparagus for the last 8.",
      "Fry the salmon in the oil, skin side first, for 4 minutes on each side.",
      "Serve with lemon and dill.",
    ],
  },
  {
    id: "salmon-rice-bowl",
    title: "Salmon rice bowl with avocado",
    kind: "main",
    minutes: 25,
    items: {
      "Salmon, raw": 120,
      "White rice, dry": 70,
      Avocado: 60,
      Cucumber: 100,
      Carrot: 60,
    },
    extras: "Soy sauce, lime juice, chilli",
    contains: ["soy", "gluten"],
    steps: [
      "Cook the rice. Fry the salmon without oil for 4 minutes on each side.",
      "Slice the avocado and cucumber and grate the carrot.",
      "Arrange everything over the rice and season with soy sauce and lime.",
    ],
  },
  {
    id: "salmon-pasta-peas",
    title: "Salmon pasta with peas",
    kind: "main",
    minutes: 20,
    items: {
      "Pasta, dry": 80,
      "Salmon, raw": 110,
      "Green peas, frozen": 100,
      "Whipping cream": 30,
    },
    extras: "Lemon, dill, salt, pepper",
    steps: [
      "Cook the pasta and add the peas for the last 3 minutes. Keep some of the water.",
      "Fry the diced salmon without oil for 4 minutes.",
      "Add the cream, lemon and pasta water and toss with the pasta.",
    ],
  },
  {
    id: "cod-tomato-couscous",
    title: "Cod in tomato sauce with couscous",
    kind: "main",
    minutes: 20,
    items: {
      "Cod, raw": 180,
      Tomato: 250,
      Courgette: 100,
      "Couscous, dry": 65,
      "Olive oil": 10,
    },
    extras: "Garlic, cumin, lemon, parsley",
    steps: [
      "Cook the courgette and garlic in the oil, then add chopped tomatoes and cumin for 8 minutes.",
      "Lay the cod in the sauce, cover and cook for 6 minutes.",
      "Pour boiling water over the couscous, rest for 5 minutes and serve with parsley.",
    ],
  },
  {
    id: "tuna-bean-salad",
    title: "Tuna and bean salad",
    kind: "main",
    minutes: 10,
    items: {
      "Tuna, canned in water": 130,
      "Kidney beans, canned": 150,
      Tomato: 120,
      Onion: 30,
      "Olive oil": 10,
    },
    extras: "Lemon juice, parsley, salt, pepper",
    steps: [
      "Drain the tuna and beans.",
      "Mix with the chopped tomato and onion, oil and lemon juice.",
    ],
  },
  {
    id: "tuna-pasta",
    title: "Tuna and tomato pasta",
    kind: "main",
    minutes: 20,
    items: {
      "Pasta, dry": 90,
      "Tuna, canned in water": 100,
      Tomato: 200,
      Onion: 40,
      "Olive oil": 8,
    },
    extras: "Garlic, chilli flakes, basil",
    steps: [
      "Cook the pasta.",
      "Soften the onion and garlic in the oil, add chopped tomatoes and simmer for 10 minutes.",
      "Stir in the drained tuna and the pasta.",
    ],
  },
  {
    id: "tomato-mozzarella-pasta",
    title: "Pasta with tomato and mozzarella",
    kind: "main",
    minutes: 20,
    items: {
      "Wholegrain pasta, cooked": 230,
      Tomato: 250,
      Mozzarella: 70,
      "Olive oil": 8,
    },
    extras: "Garlic, basil, salt, pepper",
    steps: [
      "Cook the garlic and chopped tomatoes in the oil for 10 minutes.",
      "Toss with the cooked pasta and torn mozzarella and top with basil.",
    ],
  },
  {
    id: "mushroom-risotto",
    title: "Mushroom risotto",
    kind: "main",
    minutes: 35,
    items: {
      "White rice, dry": 85,
      Mushrooms: 200,
      Onion: 40,
      Butter: 10,
      Gouda: 25,
    },
    extras: "Hot water, thyme, salt, pepper",
    steps: [
      "Brown the mushrooms in half of the butter and set aside.",
      "Soften the onion in the rest, add risotto rice and stir for a minute.",
      "Add hot water ladle by ladle for about 20 minutes, stirring often.",
      "Stir in the grated cheese, mushrooms and thyme.",
    ],
  },
  {
    id: "vegetable-omelette",
    title: "Vegetable omelette with feta",
    kind: "main",
    minutes: 15,
    items: {
      "Egg, raw": 165,
      Spinach: 60,
      "Red pepper": 80,
      Feta: 40,
      "Olive oil": 5,
    },
    extras: "Salt, pepper",
    steps: [
      "Fry the diced pepper in the oil for 4 minutes and wilt the spinach with it.",
      "Pour over the beaten eggs and cook gently until almost set.",
      "Crumble over the feta and fold.",
    ],
  },
  {
    id: "shakshuka",
    title: "Shakshuka",
    kind: "main",
    minutes: 25,
    items: {
      Tomato: 300,
      "Red pepper": 120,
      "Egg, raw": 110,
      Onion: 50,
      "Olive oil": 10,
      "White bread": 60,
    },
    extras: "Cumin, paprika, garlic, parsley",
    steps: [
      "Soften the onion and pepper in the oil with the spices.",
      "Add chopped or tinned tomatoes and simmer for 10 minutes.",
      "Make two hollows, crack in the eggs, cover and cook for 6 minutes. Serve with the bread.",
    ],
  },
  {
    id: "potato-spinach-eggs",
    title: "Potatoes with spinach and fried eggs",
    kind: "main",
    minutes: 25,
    items: {
      "Potato, raw": 300,
      Spinach: 200,
      "Egg, raw": 110,
      Butter: 10,
      "Whole milk": 40,
    },
    extras: "Nutmeg, salt, pepper",
    steps: [
      "Boil the potatoes for about 20 minutes.",
      "Wilt the spinach, stir in the milk and season with nutmeg.",
      "Fry the eggs in the butter and serve together.",
    ],
  },
  {
    id: "baked-potato-cottage",
    title: "Baked potato with cottage cheese",
    kind: "main",
    minutes: 60,
    items: {
      "Potato, raw": 350,
      "Cottage cheese": 200,
      Cucumber: 100,
      "Olive oil": 5,
    },
    extras: "Chives, lemon juice, salt, pepper",
    steps: [
      "Heat the oven to 200 °C. Prick the potato, rub it with the oil and bake for 55 minutes.",
      "Mix the cottage cheese with diced cucumber, chives and lemon juice.",
      "Cut the potato open and fill it.",
    ],
  },
  {
    id: "baked-feta-vegetables",
    title: "Baked feta with vegetables",
    kind: "main",
    minutes: 35,
    items: {
      Feta: 100,
      Tomato: 200,
      Courgette: 150,
      Aubergine: 150,
      "Olive oil": 10,
      "White bread": 50,
    },
    extras: "Oregano, garlic, pepper",
    steps: [
      "Heat the oven to 200 °C. Toss the diced vegetables with the oil and oregano.",
      "Place the feta in the middle and bake for 25 minutes.",
      "Serve with the bread.",
    ],
  },
  {
    id: "red-lentil-soup",
    title: "Red lentil soup",
    kind: "main",
    minutes: 25,
    items: {
      "Red lentils, dry": 80,
      Carrot: 100,
      Tomato: 150,
      Onion: 50,
      "Olive oil": 8,
    },
    extras: "Water, cumin, paprika, lemon juice",
    steps: [
      "Soften the diced onion and carrot in the oil with the spices.",
      "Add the lentils, tomatoes and 500 ml of water and simmer for 18 minutes.",
      "Blend if you like and season with lemon juice and salt.",
    ],
  },
  {
    id: "lentil-bolognese",
    title: "Lentil bolognese",
    kind: "main",
    minutes: 30,
    items: {
      "Pasta, dry": 80,
      "Red lentils, dry": 50,
      Tomato: 250,
      Carrot: 60,
      Onion: 50,
      "Olive oil": 8,
    },
    extras: "Water, garlic, oregano, salt",
    steps: [
      "Soften the finely diced onion and carrot in the oil.",
      "Add the lentils, tomatoes, oregano and 200 ml of water and simmer for 20 minutes.",
      "Serve with the cooked pasta.",
    ],
  },
  {
    id: "chickpea-curry",
    title: "Chickpea and spinach curry",
    kind: "main",
    minutes: 25,
    items: {
      "Chickpeas, canned": 200,
      Spinach: 120,
      Tomato: 200,
      Onion: 50,
      "White rice, dry": 60,
      "Rapeseed oil": 8,
    },
    extras: "Curry spices, garlic, ginger",
    steps: [
      "Cook the rice.",
      "Soften the onion in the oil with the spices, garlic and ginger.",
      "Add the tomatoes and drained chickpeas for 12 minutes and stir in the spinach at the end.",
    ],
  },
  {
    id: "black-bean-bowl",
    title: "Black bean bowl with sweetcorn",
    kind: "main",
    minutes: 20,
    items: {
      "Black beans, cooked": 180,
      "Brown rice, cooked": 180,
      "Sweetcorn, cooked": 80,
      Tomato: 100,
      Avocado: 60,
    },
    extras: "Lime juice, cumin, coriander, salt",
    steps: [
      "Warm the beans with cumin and a splash of water.",
      "Serve over the warm rice with the sweetcorn, diced tomato and avocado.",
      "Season with lime juice and coriander.",
    ],
  },
  {
    id: "tofu-vegetable-stir-fry",
    title: "Crispy tofu with vegetables and rice",
    kind: "main",
    minutes: 30,
    items: {
      "Tofu, firm": 180,
      "White rice, dry": 70,
      "Broccoli, raw": 150,
      "Red pepper": 100,
      "Rapeseed oil": 10,
    },
    extras: "Soy sauce, ginger, garlic",
    contains: ["soy", "gluten"],
    steps: [
      "Cook the rice.",
      "Fry the diced, well-dried tofu in the oil for 8 minutes until crisp, then set aside.",
      "Fry the vegetables with ginger, garlic and a splash of water for 5 minutes.",
      "Return the tofu and season with soy sauce.",
    ],
  },
  {
    id: "sweet-potato-chickpea-tray",
    title: "Roasted sweet potato with chickpeas",
    kind: "main",
    minutes: 40,
    items: {
      "Sweet potato, raw": 300,
      "Chickpeas, canned": 150,
      Hummus: 50,
      Kale: 60,
      "Olive oil": 10,
    },
    extras: "Paprika, cumin, lemon juice, salt",
    steps: [
      "Heat the oven to 200 °C. Roast the diced sweet potato and chickpeas in the oil and spices for 30 minutes.",
      "Add the kale for the last 5 minutes.",
      "Serve with the hummus and lemon juice.",
    ],
  },
  {
    id: "quinoa-roast-vegetables",
    title: "Quinoa with roasted vegetables",
    kind: "main",
    minutes: 35,
    items: {
      "Quinoa, dry": 75,
      Courgette: 150,
      "Red pepper": 120,
      Onion: 50,
      "Olive oil": 12,
      Almonds: 20,
    },
    extras: "Lemon juice, parsley, salt",
    steps: [
      "Heat the oven to 210 °C and roast the vegetables in the oil for 25 minutes.",
      "Rinse the quinoa and simmer it in double the amount of water for 15 minutes.",
      "Mix with lemon juice and parsley and top with chopped almonds.",
    ],
  },
  {
    id: "bulgur-chickpea-salad",
    title: "Bulgur salad with chickpeas",
    kind: "main",
    minutes: 20,
    items: {
      "Bulgur, dry": 70,
      "Chickpeas, canned": 120,
      Tomato: 150,
      Cucumber: 120,
      "Olive oil": 12,
    },
    extras: "Lemon juice, parsley, mint, salt",
    steps: [
      "Simmer the bulgur in double the amount of water for 12 minutes and let it cool.",
      "Mix with the diced vegetables, chickpeas, herbs, oil and lemon juice.",
    ],
  },
  {
    id: "couscous-feta-salad",
    title: "Couscous salad with feta and mint",
    kind: "main",
    minutes: 15,
    items: {
      "Couscous, dry": 75,
      Feta: 60,
      Cucumber: 120,
      Tomato: 120,
      "Olive oil": 8,
    },
    extras: "Lemon juice, mint, pepper",
    steps: [
      "Pour the same amount of boiling water over the couscous and rest for 5 minutes.",
      "Fluff it up and mix with the diced vegetables, feta, mint, oil and lemon juice.",
    ],
  },
  {
    id: "cauliflower-lentil-curry",
    title: "Cauliflower and lentil curry",
    kind: "main",
    minutes: 30,
    items: {
      Cauliflower: 250,
      "Red lentils, dry": 60,
      Tomato: 150,
      "Yogurt, plain": 60,
      "Rapeseed oil": 10,
    },
    extras: "Water, curry spices, garlic, ginger",
    steps: [
      "Fry the cauliflower florets in the oil with the spices for 5 minutes.",
      "Add the lentils, tomatoes and 300 ml of water and simmer for 18 minutes.",
      "Serve with the yogurt.",
    ],
  },
  {
    id: "hummus-vegetable-sandwich",
    title: "Hummus sandwich with grilled vegetables",
    kind: "main",
    minutes: 20,
    items: {
      "Wholegrain bread": 100,
      Hummus: 70,
      Aubergine: 120,
      "Red pepper": 80,
      "Olive oil": 8,
    },
    extras: "Lemon juice, salt, pepper",
    steps: [
      "Fry the sliced aubergine and pepper in the oil for 10 minutes until soft.",
      "Spread the bread with the hummus and fill it with the vegetables and lemon juice.",
    ],
  },
  // Snacks
  {
    id: "apple-peanut-butter",
    title: "Apple with peanut butter",
    kind: "snack",
    minutes: 5,
    items: { Apple: 150, "Peanut butter": 20 },
    steps: ["Slice the apple and dip it in the peanut butter."],
  },
  {
    id: "yogurt-honey-almonds",
    title: "Yogurt with honey and almonds",
    kind: "snack",
    minutes: 5,
    items: { "Greek yogurt, plain": 200, Honey: 10, Almonds: 15 },
    steps: ["Top the yogurt with the honey and chopped almonds."],
  },
  {
    id: "hummus-carrots",
    title: "Hummus with carrot and cucumber sticks",
    kind: "snack",
    minutes: 5,
    items: { Hummus: 70, Carrot: 100, Cucumber: 100 },
    steps: ["Cut the vegetables into sticks and dip them in the hummus."],
  },
  {
    id: "banana-berry-smoothie",
    title: "Banana and berry smoothie",
    kind: "snack",
    minutes: 5,
    items: { Banana: 100, Strawberries: 120, "Yogurt, plain": 150 },
    steps: ["Blend everything with a splash of water until smooth."],
  },
  {
    id: "stuffed-dates",
    title: "Dates filled with walnuts",
    kind: "snack",
    minutes: 5,
    items: { "Dates, dried": 40, Walnuts: 15 },
    steps: ["Remove the stones and fill each date with a piece of walnut."],
  },
  {
    id: "cottage-cheese-pineapple",
    title: "Cottage cheese with pineapple",
    kind: "snack",
    minutes: 5,
    items: { "Cottage cheese": 200, Pineapple: 120 },
    steps: ["Dice the pineapple and fold it into the cottage cheese."],
  },
  {
    id: "egg-tomato-snack",
    title: "Boiled eggs with tomato",
    kind: "snack",
    minutes: 10,
    items: { "Egg, boiled": 110, Tomato: 120 },
    extras: "Salt, pepper, chives",
    steps: ["Halve the eggs and season them. Eat with the sliced tomato."],
  },
];

export const recipeKinds = {
  breakfast: "Breakfast",
  main: "Meals",
  snack: "Snacks",
};

// Foods that ZWEI recognizes in recipes and in what a person has written, in English and
// German. "contains" is used for diets and exclusions. Pantry foods are part of almost
// every dish and therefore say nothing about taste.
const foods = [
  ["rice", "rice reis risotto"],
  ["pasta", "pasta noodle spaghetti penne lasagne nudel", ["gluten"]],
  ["sweet potato", "sweet potato|susskartoffel"],
  ["potatoes", "potato kartoffel pommes fries"],
  ["oats", "oats oatmeal porridge muesli granola hafer", ["gluten"]],
  ["couscous", "couscous", ["gluten"]],
  ["bulgur", "bulgur", ["gluten"]],
  ["quinoa", "quinoa"],
  ["bread", "bread toast sandwich brot brotchen", ["gluten"]],
  ["flour", "flour mehl", ["gluten"], true],
  ["apple", "apple apfel"],
  ["banana", "banana banane"],
  ["orange", "orange"],
  ["mandarin", "mandarin"],
  ["pear", "pear birne"],
  ["grapes", "grape traube"],
  ["strawberries", "strawberry strawberries erdbeer"],
  ["blueberries", "blueberry blueberries heidelbeer blaubeer"],
  ["raspberries", "raspberry raspberries himbeer"],
  ["mango", "mango"],
  ["pineapple", "pineapple ananas"],
  ["kiwi", "kiwi"],
  ["peach", "peach pfirsich"],
  ["plum", "plum pflaume"],
  ["watermelon", "watermelon wassermelone"],
  ["dates", "dates datteln"],
  ["avocado", "avocado guacamole"],
  ["tomato", "tomato tomate"],
  ["cucumber", "cucumber gurke"],
  ["peppers", "red pepper|bell pepper|paprika"],
  ["carrot", "carrot karotte mohre"],
  ["broccoli", "broccoli brokkoli"],
  ["cauliflower", "cauliflower blumenkohl"],
  ["courgette", "courgette zucchini"],
  ["aubergine", "aubergine eggplant"],
  ["mushrooms", "mushroom champignon pilze"],
  ["spinach", "spinach spinat"],
  ["salad", "lettuce salad salat"],
  ["kale", "kale grunkohl"],
  ["cabbage", "cabbage weisskohl rotkohl"],
  ["onion", "onion zwiebel", [], true],
  ["garlic", "garlic knoblauch", [], true],
  ["leek", "leek lauch"],
  ["green beans", "green beans|grune bohnen"],
  ["peas", "peas erbsen"],
  ["sweetcorn", "sweetcorn mais"],
  ["asparagus", "asparagus spargel"],
  ["beetroot", "beetroot rote bete"],
  ["lentils", "lentil linsen dal"],
  ["chickpeas", "chickpea kichererbsen falafel"],
  ["beans", "kidney beans|black beans|beans|bohnen"],
  ["tofu", "tofu", ["soy"]],
  ["hummus", "hummus humus"],
  ["chicken", "chicken hahnchen huhn", ["meat"]],
  ["turkey", "turkey pute", ["meat"]],
  ["beef", "beef rind hackfleisch steak bolognese burger", ["meat", "beef"]],
  ["pork", "pork schwein schnitzel bacon", ["meat", "pork"]],
  ["salmon", "salmon lachs", ["fish"]],
  ["cod", "cod kabeljau dorsch", ["fish"]],
  ["tuna", "tuna thunfisch", ["fish"]],
  [
    "eggs",
    "egg eggs ei eier ruhrei spiegelei omelette omelett",
    ["animal", "eggs"],
  ],
  ["milk", "milk milch", ["animal", "dairy"], true],
  ["yogurt", "yogurt yoghurt joghurt skyr quark", ["animal", "dairy"]],
  ["cottage cheese", "cottage cheese|huttenkase", ["animal", "dairy"]],
  ["mozzarella", "mozzarella", ["animal", "dairy"]],
  ["feta", "feta", ["animal", "dairy"]],
  ["cheese", "cheese gouda parmesan kase", ["animal", "dairy"]],
  ["butter", "butter", ["animal", "dairy"], true],
  ["cream", "cream sahne", ["animal", "dairy"], true],
  ["oil", "oil olivenol rapsol", [], true],
  ["almonds", "almond mandel", ["nuts"]],
  ["walnuts", "walnut walnuss walnusse", ["nuts"]],
  ["hazelnuts", "hazelnut haselnuss haselnusse", ["nuts"]],
  ["cashews", "cashew", ["nuts"]],
  ["peanut butter", "peanut butter|peanut|erdnuss", ["nuts"]],
  ["chia seeds", "chia"],
  ["honey", "honey honig", ["animal"], true],
  ["sugar", "sugar zucker", [], true],
];
// A phrase with several words is separated by "|" from the words after it.
const parseWords = (text) =>
  text.includes("|") ? text.split("|") : text.split(" ");
const known = new Map();
const terms = [];
for (const [name, words, contains = [], pantry = false] of foods) {
  known.set(name, { name, contains, pantry });
  for (const part of parseWords(words)) terms.push([part, name]);
}
// Longer terms win, so "pineapple" is not an apple and "peanut butter" is not butter.
terms.sort((a, b) => b[0].length - a[0].length);

const plain = (value) =>
  value
    .toLowerCase()
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}]+/gu, " ")
    .trim();
// Drinks named after milk are not dairy and say little about cooking.
const ignored = /\b(coconut|almond|soy|soya|oat|rice) (milk|drink)\b/g;
// Compound words such as "Bratkartoffeln" contain a longer term. Short ones would be
// found by accident ("Eis" is ice cream, not an egg).
const matches = (word, term) =>
  term.length < 4
    ? word === term
    : term.length < 5
      ? word.startsWith(term) || word.endsWith(term)
      : word.includes(term);

// The names of all foods recognized in a text written by a person or in an ingredient.
export function recognizeFoods(value) {
  let text = ` ${plain(String(value ?? "")).replace(ignored, " ")} `;
  const found = new Set();
  for (const [term, name] of terms)
    if (term.includes(" ") && text.includes(` ${term}`)) {
      found.add(name);
      text = text.replaceAll(` ${term}`, " ");
    }
  for (const word of text.split(" ").filter(Boolean)) {
    const match = terms.find(
      ([term]) => !term.includes(" ") && matches(word, term),
    );
    if (match) found.add(match[1]);
  }
  return [...found];
}

const values = new Map(
  Object.values(ingredientGroups)
    .flat()
    .map(([name, per100, protein, carbs, fat]) => [
      name,
      { name, per100, protein, carbs, fat },
    ]),
);
export const recipes = catalogue.map((recipe) => {
  const names = Object.keys(recipe.items);
  const parts = [...new Set(names.flatMap(recognizeFoods))].map((name) =>
    known.get(name),
  );
  return {
    ...recipe,
    // The same shape as the ingredients of a meal, so a recipe can be saved as one.
    items: names.map((name) => ({
      ...values.get(name),
      grams: recipe.items[name],
    })),
    // What says something about taste.
    foods: parts.filter((food) => !food.pantry).map((food) => food.name),
    contains: [
      ...new Set([
        ...parts.flatMap((food) => food.contains),
        ...(recipe.contains ?? []),
      ]),
    ],
  };
});
export const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));

// The ingredients a person can choose from: every food that decides about a recipe,
// in the groups of the ingredient menu.
const used = new Set(recipes.flatMap((recipe) => recipe.foods));
export const foodGroups = Object.entries(ingredientGroups).map(
  ([group, items]) => [
    group === "Nuts, oils and sweet" ? "Nuts and seeds" : group,
    [...new Set(items.flatMap(([name]) => recognizeFoods(name)))].filter(
      (name) => used.has(name),
    ),
  ],
);
export const likableFoods = new Set(foodGroups.flatMap(([, names]) => names));

export const defaultPreferences = { diet: "all", avoid: [], likes: [] };
export const diets = {
  all: { label: "Everything", without: [] },
  pescatarian: { label: "Pescatarian", without: ["meat"] },
  vegetarian: { label: "Vegetarian", without: ["meat", "fish"] },
  vegan: { label: "Vegan", without: ["meat", "fish", "animal"] },
};
export const exclusions = {
  pork: "Pork",
  beef: "Beef",
  fish: "Fish",
  eggs: "Eggs",
  dairy: "Dairy",
  gluten: "Gluten",
  nuts: "Nuts and peanuts",
  soy: "Soy",
};
export const suits = (recipe, { diet, avoid }) =>
  ![...diets[diet].without, ...avoid].some((part) =>
    recipe.contains.includes(part),
  );
